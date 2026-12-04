# Requirements Document: Enterprise Cloud Compliance Auditor

## Introduction
A Python CLI tool that scans Infrastructure-as-Code (IaC) files for security compliance issues.

## Requirements

### Requirement 1: IaC Scanning
1.1 WHEN a user runs scan command with a directory path, THE system SHALL parse all .tf, .yaml, .json IaC files.
1.2 WHEN IaC files are parsed, THE system SHALL detect security misconfigurations including S3 public access, security groups with 0.0.0.0/0, IAM wildcard permissions, unencrypted storage.

### Requirement 2: Compliance Reporting
2.1 WHEN scanning completes, THE system SHALL output a structured report with severity level, resource identifier, issue description, and remediation.

### Requirement 3: skillforge-core Integration
3.1 THE system SHALL use skillforge-core pipeline for triage, validation, evaluation, and compilation.

### Requirement 4: Exit Codes
4.1 THE CLI SHALL exit with code 0 when no critical/high issues found, code 1 otherwise.
