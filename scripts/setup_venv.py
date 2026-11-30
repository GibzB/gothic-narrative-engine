#!/usr/bin/env python3
"""
Virtual environment setup script for Kiro-SkillForge.

This script creates a Python virtual environment and installs dependencies
for both the root project and all sub-packages.

Usage:
    python scripts/setup_venv.py [--dev] [--recreate]

Options:
    --dev       Install development dependencies
    --recreate  Remove existing venv and create a new one
"""

import argparse
import os
import subprocess
import sys
from pathlib import Path


def run_command(cmd: list[str], cwd: Path | None = None) -> int:
    """Run a command and return the exit code."""
    print(f"Running: {' '.join(cmd)}")
    result = subprocess.run(cmd, cwd=cwd)
    return result.returncode


def get_project_root() -> Path:
    """Get the project root directory."""
    return Path(__file__).parent.parent.resolve()


def create_venv(project_root: Path, recreate: bool) -> Path:
    """Create a virtual environment."""
    venv_path = project_root / ".venv"

    if recreate and venv_path.exists():
        print(f"Removing existing venv at {venv_path}")
        import shutil
        shutil.rmtree(venv_path)

    if not venv_path.exists():
        print(f"Creating virtual environment at {venv_path}")
        run_command([sys.executable, "-m", "venv", str(venv_path)])
    else:
        print(f"Virtual environment already exists at {venv_path}")

    return venv_path


def get_pip_path(venv_path: Path) -> str:
    """Get the path to pip in the virtual environment."""
    if sys.platform == "win32":
        return str(venv_path / "Scripts" / "pip")
    return str(venv_path / "bin" / "pip")


def install_dependencies(project_root: Path, venv_path: Path, dev: bool) -> None:
    """Install project dependencies."""
    pip_path = get_pip_path(venv_path)

    # Upgrade pip
    print("Upgrading pip...")
    run_command([pip_path, "install", "--upgrade", "pip", "wheel", "setuptools"])

    # Install root project
    print("Installing root project dependencies...")
    if dev:
        run_command([pip_path, "install", "-e", f"{project_root}[dev]"])
    else:
        run_command([pip_path, "install", "-e", str(project_root)])

    # Install sub-packages
    packages_dir = project_root / "packages"
    if packages_dir.exists():
        for pkg_dir in packages_dir.iterdir():
            if pkg_dir.is_dir() and (pkg_dir / "pyproject.toml").exists():
                print(f"Installing {pkg_dir.name}...")
                if dev:
                    run_command([pip_path, "install", "-e", f"{pkg_dir}[dev]"])
                else:
                    run_command([pip_path, "install", "-e", str(pkg_dir)])

    # Install app packages
    apps_dir = project_root / "apps"
    if apps_dir.exists():
        for app_dir in apps_dir.iterdir():
            if app_dir.is_dir() and (app_dir / "pyproject.toml").exists():
                print(f"Installing {app_dir.name}...")
                if dev:
                    run_command([pip_path, "install", "-e", f"{app_dir}[dev]"])
                else:
                    run_command([pip_path, "install", "-e", str(app_dir)])


def print_activation_instructions(venv_path: Path) -> None:
    """Print instructions for activating the virtual environment."""
    print("\n" + "=" * 60)
    print("Virtual environment setup complete!")
    print("=" * 60)

    if sys.platform == "win32":
        activate_cmd = str(venv_path / "Scripts" / "activate")
    else:
        activate_cmd = f"source {venv_path / 'bin' / 'activate'}"

    print(f"\nTo activate the virtual environment, run:\n    {activate_cmd}")
    print("\nTo verify the installation, run:\n    python -c \"import skillforge; print('Success!')\"")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Setup Python virtual environment for Kiro-SkillForge"
    )
    parser.add_argument(
        "--dev",
        action="store_true",
        help="Install development dependencies",
    )
    parser.add_argument(
        "--recreate",
        action="store_true",
        help="Remove existing venv and create a new one",
    )
    args = parser.parse_args()

    project_root = get_project_root()
    print(f"Project root: {project_root}")

    # Create virtual environment
    venv_path = create_venv(project_root, args.recreate)

    # Install dependencies
    install_dependencies(project_root, venv_path, args.dev)

    # Print activation instructions
    print_activation_instructions(venv_path)

    return 0


if __name__ == "__main__":
    sys.exit(main())
