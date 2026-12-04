#!/bin/bash
set -e
echo "Building project..."
npm run build
echo "Deploying to GitHub Pages..."
cd dist
# Create .nojekyll to prevent Jekyll processing
touch .nojekyll
git init
git config user.name "Kiro"
git config user.email "kiro@kiro.dev"
git add -A
# Always create a new commit to force update
if [ -z "$(git status --porcelain)" ]; then
  # No changes, create empty commit to force update
  git commit --allow-empty -m "Deploy to GitHub Pages (force update)"
else
  git commit -m "Deploy to GitHub Pages"
fi
# Set up remote if it doesn't exist
if ! git remote | grep -q origin; then
  git remote add origin https://github.com/GibzB/gothic-narrative-engine.git
fi
git push -f origin master:gh-pages
cd ..
rm -rf .git
