# Branch Protection Rules

This document outlines the recommended branch protection configuration for the Kiro-SkillForge repository.

## Overview

Branch protection rules ensure code quality and prevent accidental or malicious changes to critical branches. These settings should be applied to the `main` and `develop` branches.

## Recommended Configuration

### For `main` Branch

Apply these rules to the production branch:

#### Require Pull Request Reviews
- **Require a pull request before merging**: ✅ Enabled
- **Required approvals**: 1 (increase to 2 for production-critical changes)
- **Dismiss stale pull request approvals when new commits are pushed**: ✅ Enabled
- **Require review from Code Owners**: ✅ Enabled (if CODEOWNERS file exists)

#### Require Status Checks
- **Require status checks to pass before merging**: ✅ Enabled
- **Require branches to be up to date before merging**: ✅ Enabled
- **Required status checks**:
  - `lint` - Linting and type checking
  - `build` - Build verification
  - `test-node` - Node.js unit tests
  - `test-python` - Python unit tests
  - `test-pbt` - Property-based tests
  - `security` - Security scan

#### Require Conversation Resolution
- **Require conversation resolution before merging**: ✅ Enabled

#### Branch Restrictions
- **Restrict who can push to matching branches**: ✅ Enabled
  - Only allow repository admins and maintainers
- **Restrict force pushes**: ✅ Enabled
- **Allow force pushes**: ❌ Disabled
- **Allow deletions**: ❌ Disabled

### For `develop` Branch

Apply these rules to the development branch (less strict than main):

#### Require Pull Request Reviews
- **Require a pull request before merging**: ✅ Enabled
- **Required approvals**: 1
- **Dismiss stale pull request approvals when new commits are pushed**: ✅ Enabled

#### Require Status Checks
- **Require status checks to pass before merging**: ✅ Enabled
- **Required status checks**:
  - `lint` - Linting and type checking
  - `build` - Build verification

#### Branch Restrictions
- **Restrict force pushes**: ✅ Enabled
- **Allow deletions**: ❌ Disabled

## Setting Up Branch Protection via GitHub UI

1. Navigate to repository **Settings** → **Branches**
2. Click **Add branch protection rule**
3. Enter branch name pattern (e.g., `main`)
4. Configure the options listed above
5. Click **Create** or **Save changes**

## Setting Up Branch Protection via GitHub CLI

```bash
# Install GitHub CLI if not already installed
# brew install gh

# Create branch protection rule for main branch
gh api -X PUT repos/{owner}/{repo}/branches/main/protection \
  --input - << EOF
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["lint", "build", "test-node", "test-python", "test-pbt", "security"]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": true,
    "required_approving_review_count": 1
  },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF
```

## Setting Up Branch Protection via GitHub Actions

Create `.github/workflows/branch-protection.yml`:

```yaml
name: Configure Branch Protection

on:
  push:
    paths:
      - '.github/workflows/branch-protection.yml'
  workflow_dispatch:

jobs:
  configure:
    runs-on: ubuntu-latest
    steps:
      - name: Configure branch protection
        uses: actions/github-script@v7
        with:
          script: |
            await github.rest.repos.updateBranchProtection({
              owner: context.repo.owner,
              repo: context.repo.repo,
              branch: 'main',
              required_status_checks: {
                strict: true,
                contexts: ['lint', 'build', 'test-node', 'test-python', 'test-pbt', 'security']
              },
              enforce_admins: true,
              required_pull_request_reviews: {
                dismiss_stale_reviews: true,
                require_code_owner_reviews: true,
                required_approving_review_count: 1
              },
              restrictions: null,
              required_linear_history: true,
              allow_force_pushes: false,
              allow_deletions: false
            });
```

## CODEOWNERS File

Create a `.github/CODEOWNERS` file to require reviews from specific teams:

```
# Default owners for everything
* @gibzb

# Core package requires review from maintainers
/packages/skillforge-core/ @gibzb

# Security-sensitive files require admin review
/.github/workflows/ @gibzb
/.kiro/hooks/ @gibzb
```

## Workflow Permissions

Ensure GitHub Actions has the correct permissions:

1. Go to **Settings** → **Actions** → **General**
2. Under **Workflow permissions**, select:
   - **Read and write permissions** for standard workflows
   - Check **Allow GitHub Actions to create and approve pull requests** if using automated PR workflows

## Security Considerations

1. **Never allow force pushes** to protected branches
2. **Require signed commits** for enhanced security (optional but recommended)
3. **Enable vulnerability alerts** in repository settings
4. **Review Dependabot alerts** regularly
5. **Use secrets** for sensitive data (never hardcode credentials)

## Verification

After setting up branch protection:

1. Attempt to push directly to `main` - should be rejected
2. Create a PR with failing tests - should not be mergeable
3. Create a PR with passing tests - should be mergeable after required approvals

## Troubleshooting

### Status checks not appearing
- Ensure CI workflow has run at least once
- Check that job names in workflow match branch protection settings

### Unable to merge despite passing checks
- Check if all required reviewers have approved
- Verify no unresolved conversations exist
- Ensure PR is up to date with base branch

### Admin bypass
- If `enforce_admins` is false, admins can bypass protection
- Consider enabling admin enforcement for production branches
