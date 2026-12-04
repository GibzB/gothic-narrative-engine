# Kiro-SkillForge

**Autonomous AI Skill Compiler & Gothic Narrative Engine**

## Overview

Kiro-SkillForge is an autonomous compilation pipeline that transforms natural language specifications into verifiable, production-ready skills through a rigorous 4-phase process:

1. **Synthesis Phase** - Parse natural language specs into structured skill definitions
2. **Property-Based Testing (PBT)** - Generate and execute comprehensive test suites
3. **Diagnostics Phase** - Analyze test results and identify edge cases
4. **MCP Compilation** - Package skills as Model Context Protocol tools

The project includes two demonstration applications that showcase the pipeline's capabilities:

- **Enterprise Cloud Compliance Auditor** - Infrastructure-as-Code validation for AWS, Azure, and GCP
- **Gothic Narrative Engine** - An interactive horror storytelling experience with procedural generation

## Features

### skillforge-core

- Automated skill synthesis from natural language specifications
- Property-based test generation with counterexample detection
- Diagnostic analysis with actionable feedback
- MCP (Model Context Protocol) compilation for seamless integration

### App 1: Enterprise Cloud Compliance Auditor

- Multi-cloud IaC validation (AWS CloudFormation, Azure ARM, GCP Deployment Manager)
- Security policy enforcement and compliance checking
- Configurable rule sets and custom policy support
- Detailed violation reports with remediation suggestions

### App 2: Gothic Narrative Engine

- Interactive horror storytelling with branching narratives
- Procedural content generation using AI
- Atmospheric 3D visuals powered by Three.js
- Real-time story adaptation based on user choices

## Quick Start

### Prerequisites

- Node.js 18+
- Python 3.11+
- pnpm

### Running the Gothic Narrative Engine (Frontend)

```bash
cd apps/app2-spooky-game-engine
pnpm install
pnpm dev
```

### Running the Backend API

```bash
cd apps/app2-spooky-game-engine/backend
pip install -r requirements.txt
uvicorn server:app --reload
```

### Running the Compliance Auditor

```bash
cd apps/app1-enterprise-compliance
pip install -r requirements.txt
python -m skillforge.compliance run --config config.yaml
```

## Tech Stack

| Component | Technology |
|-----------|------------|
| Backend | Python, FastAPI |
| Frontend | React, TypeScript |
| 3D Graphics | Three.js |
| Testing | pytest, Hypothesis |
| Build | Vite, pnpm |

## Live Demo

Experience the Gothic Narrative Engine: **https://gibzb.github.io/gothic-narrative-engine/**

## Project Structure

```
Kiro-Skill-Forge/
├── apps/
│   ├── app1-enterprise-compliance/    # Cloud Compliance Auditor
│   └── app2-spooky-game-engine/       # Gothic Narrative Engine
├── packages/
│   └── skillforge-core/               # Core compilation pipeline
└── .github/
    └── workflows/                     # CI/CD pipelines
```

## License

MIT License - see [LICENSE](LICENSE) for details.
