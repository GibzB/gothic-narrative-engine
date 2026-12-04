# Kiro-SkillForge

**Autonomous AI Skill Compiler & Gothic Narrative Engine**

> Built for Kiroween 2026 Hackathon - Skeleton Crew Track

## Overview

Kiro-SkillForge is an autonomous compilation pipeline that transforms natural language specifications into verifiable, production-ready skills through a rigorous 4-phase process:

1. **Synthesis Phase** - Parse natural language specs into structured skill definitions
2. **Property-Based Testing (PBT)** - Generate and execute comprehensive test suites
3. **Diagnostics Phase** - Analyze test results and identify edge cases
4. **MCP Compilation** - Package skills as Model Context Protocol tools

---

## Applications

### App 1: Enterprise Cloud Compliance Auditor

A multi-cloud Infrastructure-as-Code security scanner that validates AWS CloudFormation, Azure ARM templates, and GCP Deployment Manager configs against security best practices.

**Features:**
- Multi-cloud IaC validation (AWS, Azure, GCP)
- Security policy enforcement (encryption, access controls, logging)
- Detailed violation reports with severity levels
- Configurable rule sets

**Run locally:**
```bash
cd apps/app1-enterprise-compliance
pip install -e .
python3 -m app1_compliance scan samples/
```

**Sample output:**
```
🔒 Enterprise Cloud Compliance Auditor v1.0.0
Scanning: samples/insecure_infra.tf

Found 3 violations:
CRITICAL: S3 bucket without encryption
HIGH: Public S3 bucket ACL
MEDIUM: Missing versioning on S3 bucket
```

---

### App 2: Gothic Narrative Engine

An interactive horror storytelling experience with procedural generation, atmospheric 3D visuals, and AI-driven narrative adaptation.

**Features:**
- Interactive branching narratives
- Procedural horror story generation
- Atmospheric 3D visuals (Three.js)
- Real-time story adaptation

**Live Demo:** https://gibzb.github.io/gothic-narrative-engine/

**Run locally:**
```bash
cd apps/app2-spooky-game-engine
pnpm install
pnpm dev
```

---

## Tech Stack

| Component | Technology |
|-----------|------------|
| Core Pipeline | Python, pytest, Hypothesis |
| App 1 | Python CLI |
| App 2 Frontend | React, TypeScript, Three.js |
| App 2 Backend | FastAPI |
| Build | Vite, pnpm |

## Project Structure

```
Kiro-Skill-Forge/
├── apps/
│   ├── app1-enterprise-compliance/    # Cloud Compliance Auditor
│   └── app2-spooky-game-engine/       # Gothic Narrative Engine
├── packages/
│   └── skillforge-core/               # Core compilation pipeline
├── .kiro/
│   ├── specs/                         # App specifications
│   ├── steering/                      # Project guidelines
│   └── hooks/                         # Automation hooks
└── .github/workflows/                 # CI/CD pipelines
```

## Development

### Prerequisites

- Node.js 18+
- Python 3.11+
- pnpm

### Run Tests

```bash
# Core pipeline tests
cd packages/skillforge-core
pip install -e ".[dev]"
pytest
```

## Deployment

The Gothic Narrative Engine is automatically deployed to GitHub Pages on push to main branch.

## License

MIT License

---

*Built with Kiro AI for Kiroween 2026*
