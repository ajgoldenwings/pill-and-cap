# Requirements: Deploy to pillandcap.anthonyjamespearson.com
## Introduction
Pill & Cap is built from GitHub by GitHub Actions and published as a static site at `https://pillandcap.anthonyjamespearson.com`. Pull requests are checked but never published. A merge to `main` publishes. The AWS infrastructure is defined as code in the repo. The repo has not been committed to GitHub yet, so first-time repo setup is in scope.
## Glossary
- **Site**: the Vite build output in `./dist`.
- **Pipeline**: the GitHub Actions workflows in `.github/workflows/`.
- **Stack**: the CDK stack (`PillAndCapSite`, deployed as a CloudFormation stack named `pill-and-cap-site`) that holds the hosting resources.
- **Deploy role**: the IAM role GitHub Actions assumes through OIDC.
## Requirements
### R1. Repository setup
**User story:** As the owner, I want the project in GitHub with safe defaults, so that the Pipeline has something to run against.
Acceptance criteria
1. The repo shall be initialized with `main` as the default branch and pushed to a GitHub repository.
2. The repo shall not contain `node_modules`, `dist`, `test-results`, `playwright-report`, `.env` files, or AWS credentials. `.gitignore` shall cover them.
3. `main` shall be protected: changes arrive through a pull request, and the `ci` check must pass before merge.
### R2. Continuous integration
**User story:** As a maintainer, I want every commit and pull request checked, so that broken data or code never reaches `main`.
Acceptance criteria
1. When a pull request is opened or updated, or a commit is pushed to any branch with an open pull request, the Pipeline shall run `npm ci`, `npm test`, and `npm run build`.
2. If data validation, type checking, a unit test, or the build fails, then the `ci` check shall fail and nothing shall be published.
3. The Pipeline shall run the Playwright smoke tests (`npm run test:e2e`) against the built Site. On failure it shall upload the Playwright report as an artifact.
4. Workflows shall use least-privilege `permissions` (`contents: read` by default) and cancel superseded runs for the same ref.
### R3. Continuous deployment
**User story:** As the owner, I want a merge to `main` to publish the Site, so that I never deploy by hand.
Acceptance criteria
1. When a commit lands on `main`, the Pipeline shall run the R2 checks and then publish the Site.
2. Publishing shall upload `./dist` to the hosting bucket, remove files no longer in the build, and invalidate the CloudFront cache.
3. Deploys shall not run for pull requests or forks, and only one deploy shall run at a time. A later commit shall wait for the running deploy and not cancel it mid-upload.
4. After publishing, the Pipeline shall request `https://pillandcap.anthonyjamespearson.com/` and fail the run unless it returns HTTP 200.
5. The owner shall be able to start the deploy manually (`workflow_dispatch`) from `main`.
6. The run summary shall show the commit SHA and URL that were deployed.
### R4. Hosting
**User story:** As a clinician, I want the site served quickly over HTTPS at the stated address.
Acceptance criteria
1. The Site shall be served at `https://pillandcap.anthonyjamespearson.com` from a private S3 bucket through CloudFront. The bucket shall not be publicly readable.
2. HTTP requests shall redirect to HTTPS. TLS shall use an ACM certificate for the domain, minimum protocol TLS 1.2.
3. Route 53 (hosted zone `anthonyjamespearson.com`) shall have A and AAAA alias records for `pillandcap` pointing at the distribution.
4. Hashed build assets under `assets/` shall be cached for one year as immutable. `index.html` shall be revalidated on every request.
5. CloudFront shall send security headers: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and a `Content-Security-Policy` compatible with the built Site.
6. Unknown paths shall return the site's `index.html` or a 404 page, as decided in the design after checking how the Site uses URLs.
7. Bucket versioning shall be on so a bad deploy can be recovered.
### R5. Infrastructure as code
**User story:** As the owner, I want the hosting defined in the repo, so that it can be reviewed and rebuilt.
Acceptance criteria
1. All AWS resources in R4 and R6 shall be defined as an AWS CDK app in TypeScript under `infra/`, with its own `package.json` so the site's dependencies stay free of CDK.
2. The domain name, GitHub owner, and GitHub repo shall be constants in `infra/bin/app.ts`. Account-specific identifiers (AWS account id, hosted zone id, OIDC provider ARN) shall not appear in the repo or its history. The account id shall come from the AWS credentials in use, the OIDC provider ARN shall be derived from it, and the hosted zone id shall come from `infra/.env.local` (git-ignored) locally and from the GitHub repository variable `HOSTED_ZONE_ID` in CI.
3. The Stack shall be created once by the owner from a local shell. After that, the Pipeline shall not change infrastructure.
4. When `infra/` changes, CI shall run the type check, the infra unit tests (CDK assertions), and `cdk synth`. All shall pass.
5. The Stack shall have termination protection on, and the bucket shall be retained if the Stack is deleted.
### R6. Deploy credentials
**User story:** As the owner, I want GitHub to deploy without long-lived AWS keys.
Acceptance criteria
1. The Pipeline shall authenticate with GitHub OIDC and `aws-actions/configure-aws-credentials`. No AWS access keys shall be stored in GitHub.
2. The Deploy role trust policy shall accept only the audience `sts.amazonaws.com` and a subject limited to this repo's `main` branch.
3. The Deploy role shall be allowed only to list, put, and delete objects in the hosting bucket and to create invalidations on the one distribution.
4. The Stack shall reuse the account's existing GitHub OIDC provider (`token.actions.githubusercontent.com`) and not create a second one.
5. The AWS region and role ARN shall be stored as GitHub repository variables, not in workflow files.
### R7. Documentation and rollback
**User story:** As the owner, I want to know how to set this up and undo a bad deploy.
Acceptance criteria
1. `README.md` shall document first-time setup (stack creation, GitHub variables, branch protection), how to deploy, and how to roll back.
2. Rollback shall be possible by reverting the commit on `main` and letting the Pipeline redeploy.

## Out of scope
Preview deployments per pull request, multiple environments (staging), custom WAF rules, monitoring and alerting, and changing the other sites in the `anthonyjamespearson.com` zone.
