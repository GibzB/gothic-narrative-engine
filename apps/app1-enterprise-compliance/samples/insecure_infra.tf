# INSECURE Terraform Configuration - FOR DEMO PURPOSES ONLY
# This file intentionally contains security misconfigurations

# S3 Bucket with Public Access - CRITICAL ISSUE
resource "aws_s3_bucket" "public_data" {
  bucket = "my-public-data-bucket"
  
  # VULNERABILITY: Public read access
  acl = "public-read"
}

# IAM Policy with Wildcard Permissions - HIGH ISSUE
resource "aws_iam_role_policy" "admin_access" {
  name = "admin-access-policy"
  role = aws_iam_role.app_role.id
  
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = ["*"]  # VULNERABILITY: Wildcard actions
        Resource = "*"   # VULNERABILITY: Wildcard resources
      }
    ]
  })
}

# Security Group Open to World - HIGH ISSUE
resource "aws_security_group" "web_server" {
  name        = "web-server-sg"
  description = "Security group for web server"
  
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]  # VULNERABILITY: SSH open to world
  }
  
  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]  # VULNERABILITY: HTTP open to world
  }
}

# S3 Bucket without encryption - MEDIUM ISSUE
resource "aws_s3_bucket" "logs" {
  bucket = "application-logs-bucket"
  # VULNERABILITY: No server-side encryption configured
}
