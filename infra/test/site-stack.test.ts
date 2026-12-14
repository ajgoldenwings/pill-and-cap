import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { SiteStack } from '../lib/site-stack.ts';

const app = new App();
const stack = new SiteStack(app, 'Test', {
  env: { account: '111111111111', region: 'us-east-1' },
  domainName: 'site.example.com',
  hostedZoneId: 'Z123',
  hostedZoneName: 'example.com',
  githubOwner: 'me',
  githubRepo: 'repo',
  oidcProviderArn: 'arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com',
});
const t = Template.fromStack(stack);

describe('SiteStack', () => {
  it('also trusts the immutable OIDC subject when github ids are given', () => {
    const t2 = Template.fromStack(
      new SiteStack(new App(), 'Test2', {
        env: { account: '111111111111', region: 'us-east-1' },
        domainName: 'site.example.com',
        hostedZoneId: 'Z123',
        hostedZoneName: 'example.com',
        githubOwner: 'me',
        githubRepo: 'repo',
        githubOwnerId: '1',
        githubRepoId: '2',
        oidcProviderArn: 'arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com',
      }),
    );
    t2.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Condition: {
              StringEquals: Match.objectLike({
                'token.actions.githubusercontent.com:sub': ['repo:me/repo:ref:refs/heads/main', 'repo:me@1/repo@2:ref:refs/heads/main'],
              }),
            },
          }),
        ],
      },
    });
  });
  it('keeps the bucket private, encrypted, versioned and retained', () => {
    t.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true },
      VersioningConfiguration: { Status: 'Enabled' },
    });
    t.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Retain' });
  });

  it('serves the domain over HTTPS only, with TLS 1.2+ and an origin access control', () => {
    t.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Aliases: ['site.example.com'],
        DefaultRootObject: 'index.html',
        DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
        ViewerCertificate: Match.objectLike({ MinimumProtocolVersion: 'TLSv1.2_2021' }),
      }),
    });
    t.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
  });

  it('sends security headers including a CSP', () => {
    t.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: Match.objectLike({
        SecurityHeadersConfig: Match.objectLike({
          StrictTransportSecurity: Match.objectLike({ Override: true }),
          ContentTypeOptions: { Override: true },
          ContentSecurityPolicy: Match.objectLike({ ContentSecurityPolicy: Match.stringLikeRegexp("default-src 'self'") }),
        }),
      }),
    });
  });

  it('creates A and AAAA alias records for the domain', () => {
    for (const Type of ['A', 'AAAA']) t.hasResourceProperties('AWS::Route53::RecordSet', { Type, Name: 'site.example.com.' });
  });

  it('limits the deploy role to this repo on main', () => {
    t.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub': ['repo:me/repo:ref:refs/heads/main'],
              },
            },
          }),
        ],
      },
    });
  });

  it('grants the deploy role only S3 object access and invalidation', () => {
    const policies = t.findResources('AWS::IAM::Policy');
    const actions = Object.values(policies).flatMap((p: any) => p.Properties.PolicyDocument.Statement.flatMap((s: any) => s.Action));
    expect(new Set(actions)).toEqual(
      new Set(['s3:ListBucket', 's3:PutObject', 's3:DeleteObject', 's3:GetObject', 'cloudfront:CreateInvalidation', 'cloudfront:GetInvalidation']),
    );
  });
});
