import { App } from 'aws-cdk-lib';
import { SiteStack } from '../lib/site-stack.ts';

/** Reads a required setting. Locally it comes from infra/.env.local, in GitHub Actions from repository variables. */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. See infra/.env.example.`);
  return value;
}

const app = new App();
// CloudFront certificates must be in us-east-1. The account comes from the AWS credentials in use
// (CDK_DEFAULT_ACCOUNT, set by the CDK CLI), so it is not stored in the repo.
new SiteStack(app, 'PillAndCapSite', {
  stackName: 'pill-and-cap-site',
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' },
  terminationProtection: true,
  domainName: 'pillandcap.anthonyjamespearson.com',
  hostedZoneId: required('HOSTED_ZONE_ID'),
  hostedZoneName: 'anthonyjamespearson.com',
  githubOwner: 'ajgoldenwings',
  githubRepo: 'pill-and-cap',
  githubOwnerId: '15148615',
  githubRepoId: '1495510382',
});
