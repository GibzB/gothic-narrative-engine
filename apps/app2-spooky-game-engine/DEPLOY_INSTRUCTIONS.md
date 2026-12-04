# GitHub Pages Deployment Instructions

The app is ready to deploy to GitHub Pages. Run the following commands:

```bash
cd /Users/bizee/Documents/Code_Projects/Kiro-Skill-Forge/apps/app2-spooky-game-engine
./deploy.sh
```

## Expected GitHub Pages URL

After deployment, the app will be available at:

```
https://GibzB.github.io/gothic-narrative-engine/kiro-skillforge/apps/app2-spooky-game-engine/
```

## How it works

1. `npm run build` - Builds the React app with TypeScript
2. The deploy script initializes a git repo in the `dist/` folder
3. Commits the build artifacts
4. Pushes to the `gh-pages` branch of `https://github.com/GibzB/gothic-narrative-engine.git`
5. GitHub Pages serves the site from the `gh-pages` branch

## Verify deployment

After running deploy, visit the URL above in your browser to see the Spooky Gothic Narrative Engine app live on GitHub Pages!
