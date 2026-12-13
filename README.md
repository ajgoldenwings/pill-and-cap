# Pill & Cap
> Connects prescription tablets with mushroom caps in three tiny words. It is playful, visual, and easy to remember out loud.

## Run locally

Requirements: Node.js 22.12 or newer (`.nvmrc` pins 24; run `nvm use` if you use nvm) and npm.

```
npm ci          # install dependencies
npm run dev     # start the dev server at http://localhost:5173
```

The dev server reloads on changes. The data in `data/` is validated when the app starts, and a bad reference stops it with the file, row and field.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Type check, validate data, build the site into `dist/` |
| `npm run preview` | Serve the built `dist/` at http://localhost:4173 |
| `npx playwright install chromium` | One-time browser download for the end-to-end tests |
| `npm run test:e2e` | Responsive, theme and accessibility tests (Playwright). It builds and serves the site itself. |

To check the hosting code, see `infra/` and the Deploy section below.

## Deploy

Live site: https://pillandcap.anthonyjamespearson.com

Pull requests run the `ci` check (tests, build, Playwright) and publish nothing. A merge to `main` runs the same checks, then uploads the tested build to S3 and invalidates CloudFront. Hosting is defined as an AWS CDK app in `infra/` (private S3 bucket, CloudFront, ACM certificate, Route 53 records, and a GitHub OIDC deploy role limited to `main`).

### First-time setup
1. Create the stack once, in `us-east-1`, from a shell with AWS credentials that can create these resources. The account must be CDK-bootstrapped in `us-east-1` (it is today).
   ```
   cd infra
   cp .env.example .env.local   # then set HOSTED_ZONE_ID to the Route 53 hosted zone id
   npm ci
   npx cdk diff
   npx cdk deploy
   ```
   The certificate validates through Route 53 automatically. The first CloudFront create takes about 10 minutes.
2. Read the outputs:
   ```
   aws cloudformation describe-stacks --region us-east-1 --stack-name pill-and-cap-site --query "Stacks[0].Outputs"
   ```
3. In GitHub, go to Settings, Secrets and variables, Actions, Variables. Add: `HOSTED_ZONE_ID` (the Route 53 zone id, used by the infra check), `AWS_REGION` = `us-east-1`, `AWS_DEPLOY_ROLE_ARN` = `DeployRoleArn`, `SITE_BUCKET` = `BucketName`, `DISTRIBUTION_ID` = `DistributionId`. No secrets are needed.
4. In Settings, Branches, protect `main`: require a pull request and the `ci` status check.
5. Push to `main`, or run the `deploy` workflow from the Actions tab.

### Deploy and roll back
- Deploy: merge a pull request into `main`.
- Roll back: revert the commit on `main`. The pipeline redeploys the previous content. The bucket is versioned, so overwritten files are also recoverable for 30 days.
- Infrastructure changes are not deployed by the pipeline. Review with `cd infra && npx cdk diff`, then run `npx cdk deploy`. Do not rename construct IDs in `infra/lib/site-stack.ts`; that replaces resources.
