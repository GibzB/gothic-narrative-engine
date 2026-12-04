# Enterprise Cloud Compliance Auditor

A skillforge-core powered infrastructure-as-code security scanner for the Kiro-SkillForge Kiroween 2026 submission.

## Overview

This application scans Terraform, CloudFormation, and other IaC files for security compliance issues. It demonstrates the 4-phase skillforge pipeline:

1. **Triage** - Classifies IaC files by type and complexity
2. **Validation** - Checks structural integrity of IaC templates
3. **Evaluation** - Runs compliance rules against resources
4. **Compilation** - Generates actionable remediation reports

## Features

- 🔍 Multi-format IaC scanning (Terraform, JSON, YAML)
- 📊 Severity-based issue classification (Critical, High, Medium, Low)
- 🛠️ Remediation suggestions for each finding
- 📋 Text and JSON output formats
- ⚡ Fast pattern-based detection

## Quick Start

```bash
# Scan a directory
python -m app1_compliance scan ./samples/

# Output as JSON
python -m app1_compliance scan ./samples/ --format json

# Save to file
python -m app1_compliance scan ./samples/ --output report.json
```

## Compliance Rules

| Rule ID | Severity | Issue |
|---------|----------|-------|
| S3_PUBLIC_ACCESS | 🔴 Critical | S3 bucket allows public access |
| IAM_WILDCARD_POLICY | 🟠 High | IAM policy uses wildcard (*) permissions |
| SECURITY_GROUP_OPEN | 🟠 High | Security group open to 0.0.0.0/0 |
| ENCRYPTION_DISABLED | 🟡 Medium | Resource lacks encryption |
| LOGGING_DISABLED | 🔵 Low | Access logging not enabled |

## Sample Output

```
============================================================
  ENTERPRISE CLOUD COMPLIANCE AUDIT REPORT
  Powered by Kiro-SkillForge
============================================================

📊 SUMMARY
   Files Scanned: 2
   Total Issues: 5
   🔴 Critical: 1
   🟠 High: 3
   🟡 Medium: 1

📋 DETAILED FINDINGS
------------------------------------------------------------

📁 File: samples/insecure_infra.tf

  🔴 [CRITICAL] S3 Bucket Public Access
     Rule ID: S3_PUBLIC_ACCESS
     Line: 7
     Issue: S3 bucket allows public access
     Fix: Set 'public_access_block' configuration or remove 'public-read' ACL
```

## Architecture

```
app1-enterprise-compliance/
├── src/app1_compliance/
│   ├── __init__.py      # Package init
│   ├── __main__.py      # CLI entry point
│   ├── cli.py           # Argument parsing
│   └── scanner.py       # Core scanning engine
├── samples/
│   ├── insecure_infra.tf  # Demo with issues
│   └── secure_infra.tf    # Best practices
└── README.md
```

## Integration with skillforge-core

This app imports from the shared `packages/skillforge-core` library, demonstrating the Skeleton Crew requirement of a lean core powering multiple applications.

## License

MIT License - Part of Kiro-SkillForge
