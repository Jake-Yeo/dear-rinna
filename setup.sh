#!/usr/bin/env bash
# Usage: bash setup.sh [repo-name]   (default: dear-rinna)
# Creates the public repo, publishes index.html with GitHub Pages, and prints the link.
# Needs: git, and the GitHub CLI (https://cli.github.com) signed in with `gh auth login`.
set -e
REPO="${1:-dear-rinna}"
cd "$(dirname "$0")"
git init -b main
git add index.html
git commit -m "Birthday placeholder page"
gh repo create "$REPO" --public --source=. --push
USER=$(gh api user --jq .login)
gh api -X POST "repos/$USER/$REPO/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null
echo
echo "Done. Your page (live in about a minute):  https://$USER.github.io/$REPO/"
