"""CLI Entry Point for Enterprise Cloud Compliance Auditor."""

import sys
import argparse
from pathlib import Path
from .scanner import IaCScanner, Finding


def main():
    """Main entry point for the compliance scanner."""
    parser = argparse.ArgumentParser(
        prog="app1_compliance",
        description="Enterprise Cloud Compliance Auditor - IaC Security Scanner"
    )
    parser.add_argument(
        "command",
        choices=["scan"],
        help="Command to execute"
    )
    parser.add_argument(
        "path",
        help="Path to IaC file or directory to scan"
    )
    parser.add_argument(
        "--format", "-f",
        choices=["text", "json"],
        default="text",
        help="Output format"
    )
    parser.add_argument(
        "--exit-code", "-e",
        action="store_true",
        help="Exit with non-zero code on findings"
    )
    
    args = parser.parse_args()
    
    print("Enterprise Cloud Compliance Auditor v1.0.0")
    print(f"Scanning: {args.path}")
    print()
    
    scanner = IaCScanner()
    findings = scanner.scan_directory(args.path)
    
    if not findings:
        print("No security issues found!")
        return 0
    
    print(f"Found {len(findings)} violation(s):")
    print()
    
    # Sort by severity
    severity_order = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    findings.sort(key=lambda f: severity_order.get(f.severity.value, 4))
    
    for finding in findings:
        if args.format == "json":
            print(finding.to_dict())
        else:
            print(f"  [{finding.severity.value}] {finding.rule_id}: {finding.description}")
            print(f"    Resource: {finding.resource}")
            print(f"    Location: {finding.file_path}:{finding.line_number}")
            print(f"    Fix: {finding.remediation}")
            print()
    
    # Summary
    critical = sum(1 for f in findings if f.severity.value == "CRITICAL")
    high = sum(1 for f in findings if f.severity.value == "HIGH")
    medium = sum(1 for f in findings if f.severity.value == "MEDIUM")
    low = sum(1 for f in findings if f.severity.value == "LOW")
    
    print("-" * 50)
    print(f"Summary: {critical} Critical, {high} High, {medium} Medium, {low} Low")
    
    if args.exit_code and (critical > 0 or high > 0):
        return 2
    elif args.exit_code and findings:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
