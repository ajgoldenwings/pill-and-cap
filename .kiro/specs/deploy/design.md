# Design: Deploy
## Decisions
| Decision | Choice | Why | Alternative |
|---|---|---|---|
| Hosting | S3 (private) + CloudFront with Origin Access Control | Cheap, fast, fits a static Vite build, deploy is `s3 sync` plus invalidation, fully scriptable from Actions | AWS Amplify Hosting (other sites in this zone appear to use it). Less to define, but ties the build to Amplify rather than Actions. |
| IaC | AWS CDK v2 in TypeScript (`infra/`, own `package.json`) | Owner's choice. L2 constructs wire the OAC, bucket policy, certificate validation and DNS aliases with less code, and the language matches the repo. The account is already CDK-bootstrapped in `us-east-1`. | Plain CloudFormation YAML (used in the first draft). |
| AWS auth from GitHub | OIDC role, reusing the account's existing provider (its ARN is built from the deploying account, not stored in the repo) | No stored keys | Access keys in secrets (rejected) |
| Deploy trigger | Push to `main` | Matches "after a commit/PR": PRs run checks, merge publishes | Deploy from every PR (rejected, no preview env) |
| Region | `us-east-1` | CloudFront certificates must be in `us-east-1`; it is also the CLI default | |

Open question for the owner: the S3 + CloudFront choice is a recommendation. If you prefer Amplify Hosting, R4 to R6 change and the workflow becomes a single `aws amplify start-deployment` step.

## Architecture
```
GitHub push to main
  -> Actions: ci job (npm ci, test, build, e2e)
  -> deploy job: OIDC -> Deploy role -> s3 sync dist/ -> CloudFront invalidation -> curl check
Browser -> Route 53 alias -> CloudFront (ACM cert, headers policy) -> OAC -> private S3 bucket
```

## Repository layout additions
```
.github/workflows/ci.yml        pull_request + push (any branch), runs checks
.github/workflows/deploy.yml    push to main + workflow_dispatch, runs checks then deploys
infra/package.json, tsconfig.json, cdk.json   CDK app (own dependencies)
infra/bin/app.ts                constants and stack instantiation
infra/lib/site-stack.ts         the stack
infra/test/site-stack.test.ts   assertions on the synthesized template
infra/README.md                 not needed; setup lives in root README.md
```
`infra/` holds tooling only, like `tools/`. `structure.md` steering gets one line for it (task 1.3).

To avoid duplicated steps, `ci.yml` exposes `workflow_call`, and `deploy.yml` calls it as its first job. `ci.yml` triggers on `pull_request` and on `push` to branches other than `main`, so a commit to `main` runs the checks once (inside `deploy.yml`).

## CDK stack (`infra/lib/site-stack.ts`)
Constants in `bin/app.ts`: `DomainName` (`pillandcap.anthonyjamespearson.com`), `GitHubOwner` (`ajgoldenwings`), `GitHubRepo` (`pill-and-cap`). Account-specific values are not stored in the repo: the account id comes from the AWS credentials in use (`CDK_DEFAULT_ACCOUNT`), the OIDC provider ARN is built from it, and `HOSTED_ZONE_ID` comes from `infra/.env.local` locally (git-ignored, template in `infra/.env.example`) and from the GitHub repository variable `HOSTED_ZONE_ID` in CI.

Resources
- `SiteBucket`: `AWS::S3::Bucket`. Block all public access, SSE-S3, versioning on, lifecycle rule expiring noncurrent versions after 30 days.
- `SiteBucketPolicy`: allows `s3:GetObject` to `cloudfront.amazonaws.com` only when `AWS:SourceArn` is the distribution. Denies non-TLS requests.
- `Certificate`: `AWS::CertificateManager::Certificate`, DNS validation with `DomainValidationOptions` and `HostedZoneId`, so the stack creates its own validation record.
- `OriginAccessControl`: SigV4, always sign.
- `ResponseHeadersPolicy`: HSTS (1 year), nosniff, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, CSP set in task 2.2 after checking what the built Site loads (Tabulator and Chart.js are bundled, so `default-src 'self'` with `style-src 'self' 'unsafe-inline'` is the starting point since Tabulator and Chart.js set inline styles).
- `Distribution`: alias `DomainName`, `redirect-to-https`, HTTP/2 and HTTP/3, `PriceClass_100`, default root object `index.html`, compression on, managed `CachingOptimized` cache policy. Custom error responses per the routing decision below.
- `DnsA` and `DnsAAAA`: `AWS::Route53::RecordSet` alias to the distribution (hosted zone id `Z2FDTNDATAQYW2` for CloudFront targets).
- `DeployRole`: trust policy on the account's GitHub OIDC provider with
  - `token.actions.githubusercontent.com:aud` = `sts.amazonaws.com`
  - `token.actions.githubusercontent.com:sub` is one of `repo:ajgoldenwings/pill-and-cap:ref:refs/heads/main` or, because the repo uses immutable OIDC subjects, `repo:ajgoldenwings@15148615/pill-and-cap@1495510382:ref:refs/heads/main`

  Inline policy: `s3:ListBucket` on the bucket; `s3:PutObject`, `s3:DeleteObject`, `s3:GetObject` on `bucket/*`; `cloudfront:CreateInvalidation` and `cloudfront:GetInvalidation` (needed by `aws cloudfront wait`) on the distribution ARN.

Outputs: `BucketName`, `DistributionId`, `DeployRoleArn`, `SiteUrl`.

### Routing decision (R4.6)
Task 2.1 checks how the Site uses URLs. `vite.config.ts` sets `base: './'` and the design for the reference app keeps state in the URL (country selector, filters). If that state is in the query string or hash, no rewrite is needed and unknown paths return a real 404 from `index.html` fallback is not required. If any path-style routes exist, map 403 and 404 from the origin to `/index.html` with status 200.

## Caching
`s3 sync` runs twice so the cache headers differ:
1. `aws s3 sync dist/ s3://$BUCKET --delete --exclude index.html --exclude "*.html" --cache-control "public,max-age=31536000,immutable"` limited to `assets/`.
2. All other files (HTML, favicon, anything not hashed) upload with `--cache-control "no-cache"`.

Order: upload hashed assets first, then HTML, so a client never gets an `index.html` that points at missing assets. `--delete` runs on the second sync only after the new assets exist. Invalidation is `/index.html` and `/` (hashed assets never need invalidating).

Note on data: CSVs are bundled into the JS at build time (`@data` alias), so there is no separate data file to cache.

## Workflows
### `ci.yml`
```yaml
name: ci
on:
  pull_request:
  push:
    branches-ignore: [main]
  workflow_call:
permissions:
  contents: read
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
jobs:
  ci:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version-file: package.json, cache: npm }   # or a pinned version, see task 3.1
      - run: npm ci
      - run: npm test
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: npm run test:e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with: { name: playwright-report, path: playwright-report }
      - uses: actions/upload-artifact@v4
        with: { name: site, path: dist, retention-days: 1 }
```
The job named `ci` is the required status check. When called from `deploy.yml` the check name becomes `deploy / ci`; branch protection requires `ci` for pull requests, which is what matters for merging.

### `deploy.yml`
```yaml
name: deploy
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: deploy-production
  cancel-in-progress: false
jobs:
  ci:
    uses: ./.github/workflows/ci.yml
  deploy:
    needs: ci
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 10
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/download-artifact@v4
        with: { name: site, path: dist }
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}
          aws-region: ${{ vars.AWS_REGION }}
      - run: ./deploy steps (sync assets, sync rest, invalidate)
      - run: curl --fail --silent --show-error --retry 5 --retry-delay 5 -o /dev/null https://pillandcap.anthonyjamespearson.com/
      - run: echo "Deployed $GITHUB_SHA to https://pillandcap.anthonyjamespearson.com" >> "$GITHUB_STEP_SUMMARY"
```
The deployed files are the exact artifact the tests ran against, not a second build. Bucket name and distribution id are read from repository variables `SITE_BUCKET` and `DISTRIBUTION_ID` (stack outputs), alongside `AWS_DEPLOY_ROLE_ARN` and `AWS_REGION`.

Action versions are pinned to major tags. Dependabot (`.github/dependabot.yml`, weekly, `github-actions` and `npm`) keeps them current.

## First-time setup (owner, once)
1. `git init`, commit, push `main` to https://github.com/ajgoldenwings/pill-and-cap (the Pipeline's first run will fail the deploy step until step 2 and 3 are done; that is expected).
2. `cd infra && npm ci && npx cdk diff && npx cdk deploy` in `us-east-1` (the account is already bootstrapped there). Certificate validation usually takes a few minutes. The first CloudFront create takes about 10 minutes.
3. Copy stack outputs into GitHub repository variables (`AWS_DEPLOY_ROLE_ARN`, `AWS_REGION`, `SITE_BUCKET`, `DISTRIBUTION_ID`).
4. Turn on branch protection for `main` requiring `ci`.
5. Re-run the failed deploy, or push a commit.

## Risks
- The DNS record `pillandcap.anthonyjamespearson.com` must not already exist. Checked: no such record in the zone today.
- The existing OIDC provider may be used by other repos' roles. The stack only references it and never changes or deletes it.
- A strict CSP can blank the page. Task 2.2 verifies with the built site in a real browser before the header is enforced.
- The deploy IAM identity used locally needs permission to create the resources above. If it lacks them, step 2 fails and the owner picks a different profile.

## Testing
- In `infra/`: `npx tsc --noEmit`, `npm test` (CDK assertions on bucket privacy, OAC, TLS, DNS records, role trust and permissions), and `npx cdk synth`, locally and in CI.
- After stack creation: `curl -I` shows HTTPS, HSTS, correct cache headers on `index.html` versus an `assets/` file, and the S3 bucket URL returns 403.
- Pipeline test: a PR with a failing unit test is blocked and does not deploy; a merge to `main` deploys and the verify step passes.
- Rollback test: revert a trivial change and confirm the previous content returns.
