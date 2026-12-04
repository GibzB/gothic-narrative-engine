"""
IaC Scanner Module - Parses and analyzes Infrastructure-as-Code files.
"""

import json
import re
from pathlib import Path
from dataclasses import dataclass
from enum import Enum
from typing import List, Dict, Any, Optional


class Severity(Enum):
    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"


@dataclass
class Finding:
    """Represents a security finding."""
    rule_id: str
    severity: Severity
    resource: str
    file_path: str
    line_number: int
    description: str
    remediation: str
    
    def to_dict(self) -> dict:
        return {
            "rule_id": self.rule_id,
            "severity": self.severity.value,
            "resource": self.resource,
            "file_path": self.file_path,
            "line_number": self.line_number,
            "description": self.description,
            "remediation": self.remediation
        }


class IaCScanner:
    """Scans IaC files for security misconfigurations."""
    
    def __init__(self):
        self.findings: List[Finding] = []
    
    def scan_directory(self, directory: str) -> List[Finding]:
        """Scan all IaC files in a directory."""
        path = Path(directory)
        if not path.exists():
            raise FileNotFoundError(f"Directory not found: {directory}")
        
        for file_path in path.rglob("*"):
            if file_path.suffix == ".tf":
                self._scan_terraform(file_path)
            elif file_path.suffix in (".yaml", ".yml", ".json"):
                self._scan_cloudformation(file_path)
        
        return self.findings
    
    def _scan_terraform(self, file_path: Path):
        """Scan a Terraform file for security issues."""
        content = file_path.read_text()
        lines = content.split("\n")
        
        # Rule: S3 Public Access
        self._check_s3_public(file_path, content, lines)
        
        # Rule: Security Group 0.0.0.0/0
        self._check_security_group_open(file_path, content, lines)
        
        # Rule: IAM Wildcards
        self._check_iam_wildcards(file_path, content, lines)
        
        # Rule: Unencrypted Storage
        self._check_unencrypted_storage(file_path, content, lines)
    
    def _check_s3_public(self, file_path: Path, content: str, lines: List[str]):
        """Check for public S3 bucket configurations."""
        # Check for aws_s3_bucket without public access block
        bucket_pattern = r'resource\s+"aws_s3_bucket"\s+"(\w+)"'
        for match in re.finditer(bucket_pattern, content):
            bucket_name = match.group(1)
            # Check if public access block exists
            public_block = f'aws_s3_bucket_public_access_block.{bucket_name}'
            if public_block not in content:
                line_num = content[:match.start()].count("\n") + 1
                self.findings.append(Finding(
                    rule_id="S3.001",
                    severity=Severity.HIGH,
                    resource=f"aws_s3_bucket.{bucket_name}",
                    file_path=str(file_path),
                    line_number=line_num,
                    description="S3 bucket lacks public access block configuration",
                    remediation="Add aws_s3_bucket_public_access_block resource to restrict public access"
                ))
        
        # Check for explicit public ACLs
        if "public-read" in content.lower() or "public-read-write" in content.lower():
            for i, line in enumerate(lines, 1):
                if "public-read" in line.lower():
                    self.findings.append(Finding(
                        rule_id="S3.002",
                        severity=Severity.CRITICAL,
                        resource="S3 Bucket ACL",
                        file_path=str(file_path),
                        line_number=i,
                        description="S3 bucket has public-read ACL configured",
                        remediation="Set ACL to private or use bucket policies for controlled access"
                    ))
    
    def _check_security_group_open(self, file_path: Path, content: str, lines: List[str]):
        """Check for security groups open to the world."""
        open_cidr_patterns = ["0.0.0.0/0", "::/0"]
        
        for i, line in enumerate(lines, 1):
            for cidr in open_cidr_patterns:
                if cidr in line and "cidr_blocks" in line:
                    # Check for sensitive ports
                    sensitive_ports = [22, 3389, 3306, 5432, 6379, 27017]
                    for port in sensitive_ports:
                        if f"from_port = {port}" in content or f"from_port={port}" in content:
                            self.findings.append(Finding(
                                rule_id="SG.001",
                                severity=Severity.CRITICAL,
                                resource="Security Group",
                                file_path=str(file_path),
                                line_number=i,
                                description=f"Security group allows unrestricted access to sensitive port {port}",
                                remediation=f"Restrict port {port} access to known IP ranges"
                            ))
                            break
                    else:
                        self.findings.append(Finding(
                            rule_id="SG.002",
                            severity=Severity.HIGH,
                            resource="Security Group",
                            file_path=str(file_path),
                            line_number=i,
                            description="Security group has ingress rule open to 0.0.0.0/0",
                            remediation="Restrict ingress to known IP ranges or use bastion host"
                        ))
    
    def _check_iam_wildcards(self, file_path: Path, content: str, lines: List[str]):
        """Check for IAM wildcard permissions."""
        # Check for wildcard in actions
        if 'action = ["*"]' in content or 'action=["*"]' in content or 'Action": "*"' in content:
            for i, line in enumerate(lines, 1):
                if '"*"' in line and ("action" in line.lower() or "Action" in line):
                    self.findings.append(Finding(
                        rule_id="IAM.001",
                        severity=Severity.CRITICAL,
                        resource="IAM Policy",
                        file_path=str(file_path),
                        line_number=i,
                        description="IAM policy grants wildcard (*) actions",
                        remediation="Implement least-privilege by specifying only required actions"
                    ))
        
        # Check for wildcard in resources
        if 'resource = ["*"]' in content or 'resource=["*"]' in content or 'Resource": "*"' in content:
            for i, line in enumerate(lines, 1):
                if '"*"' in line and ("resource" in line.lower() or "Resource" in line):
                    self.findings.append(Finding(
                        rule_id="IAM.002",
                        severity=Severity.HIGH,
                        resource="IAM Policy",
                        file_path=str(file_path),
                        line_number=i,
                        description="IAM policy grants access to all resources (*)",
                        remediation="Scope down resource ARNs to only required resources"
                    ))
    
    def _check_unencrypted_storage(self, file_path: Path, content: str, lines: List[str]):
        """Check for unencrypted storage resources."""
        # Check for unencrypted S3 buckets
        if "aws_s3_bucket" in content:
            bucket_pattern = r'resource\s+"aws_s3_bucket"\s+"(\w+)"'
            for match in re.finditer(bucket_pattern, content):
                bucket_name = match.group(1)
                encryption_block = f"aws_s3_bucket_server_side_encryption_configuration.{bucket_name}"
                if encryption_block not in content:
                    line_num = content[:match.start()].count("\n") + 1
                    self.findings.append(Finding(
                        rule_id="ENC.001",
                        severity=Severity.MEDIUM,
                        resource=f"aws_s3_bucket.{bucket_name}",
                        file_path=str(file_path),
                        line_number=line_num,
                        description="S3 bucket does not have server-side encryption configured",
                        remediation="Add aws_s3_bucket_server_side_encryption_configuration resource"
                    ))
        
        # Check for unencrypted RDS
        if "aws_db_instance" in content and "storage_encrypted" not in content:
            self.findings.append(Finding(
                rule_id="ENC.002",
                severity=Severity.HIGH,
                resource="RDS Instance",
                file_path=str(file_path),
                line_number=1,
                description="RDS instance does not have storage encryption enabled",
                remediation="Set storage_encrypted = true for the RDS instance"
            ))
    
    def _scan_cloudformation(self, file_path: Path):
        """Scan CloudFormation template for security issues."""
        try:
            if file_path.suffix == ".json":
                content = json.loads(file_path.read_text())
            else:
                # Simple YAML-like parsing for key patterns
                content_str = file_path.read_text()
                self._scan_cloudformation_text(file_path, content_str)
                return
            
            # Scan for Security Groups
            resources = content.get("Resources", {})
            for name, resource in resources.items():
                resource_type = resource.get("Type", "")
                properties = resource.get("Properties", {})
                
                if resource_type == "AWS::EC2::SecurityGroup":
                    ingress_rules = properties.get("SecurityGroupIngress", [])
                    for rule in ingress_rules:
                        cidr = rule.get("CidrIp", "")
                        if cidr in ["0.0.0.0/0", "::/0"]:
                            port = rule.get("FromPort", "any")
                            self.findings.append(Finding(
                                rule_id="SG.003",
                                severity=Severity.HIGH,
                                resource=f"AWS::EC2::SecurityGroup.{name}",
                                file_path=str(file_path),
                                line_number=1,
                                description=f"Security group {name} allows 0.0.0.0/0 on port {port}",
                                remediation="Restrict ingress to known IP ranges"
                            ))
                
                if resource_type == "AWS::S3::Bucket":
                    if "PublicAccessBlockConfiguration" not in properties:
                        self.findings.append(Finding(
                            rule_id="S3.003",
                            severity=Severity.HIGH,
                            resource=f"AWS::S3::Bucket.{name}",
                            file_path=str(file_path),
                            line_number=1,
                            description=f"S3 bucket {name} lacks public access block",
                            remediation="Add PublicAccessBlockConfiguration to bucket properties"
                        ))
        
        except json.JSONDecodeError:
            pass
    
    def _scan_cloudformation_text(self, file_path: Path, content: str):
        """Scan CloudFormation YAML content as text."""
        lines = content.split("\n")
        
        # Check for open security groups
        for i, line in enumerate(lines, 1):
            if "0.0.0.0/0" in line or "::/0" in line:
                self.findings.append(Finding(
                    rule_id="SG.004",
                    severity=Severity.HIGH,
                    resource="Security Group",
                    file_path=str(file_path),
                    line_number=i,
                    description="Security group allows 0.0.0.0/0 ingress",
                    remediation="Restrict to known IP ranges"
                ))
            
            if "PublicAccessBlockConfiguration" not in content and "AWS::S3::Bucket" in content:
                self.findings.append(Finding(
                    rule_id="S3.004",
                    severity=Severity.HIGH,
                    resource="S3 Bucket",
                    file_path=str(file_path),
                    line_number=1,
                    description="S3 bucket lacks public access configuration",
                    remediation="Add PublicAccessBlockConfiguration"
                ))
