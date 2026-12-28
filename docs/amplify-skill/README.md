# How we used the Amplify skill

We installed the `aws-amplify` skill from the AWS Agent Toolkit and used it in Claude Code to build and deploy the web app. The session was in Korean, so the main messages are translated below.

## 1. Installing the skill

```
aws agent-toolkit add-skill --skill-name aws-amplify --region us-east-1
```

![Terminal output: aws-amplify v3 installed to Claude Code and Codex](1-install.png)

## 2. Building the web app with the skill

![Claude Code session that starts with the /aws-amplify command](2-use.png)

The screenshot is cropped to the session. In English, it says:

| Who | Message |
| --- | --- |
| Us | `/aws-amplify` Use this to deploy the application. |
| Claude | I'll check the project setup and the deployment guide first. |
| Claude | I'm blocked: the AWS CLI has no `amplifygen3` command, and the README says there is no web app yet. I'll check the credentials, how the CLI was installed and the state of the engine, then ask you. |
| Claude asks | AWS CLI 2.35.16 doesn't have the `aws amplifygen3` command needed to deploy. Update to the latest version (2.44.8 in the changelog)? It is installed in `~/.local`, so sudo isn't needed. **Our answer: Update** |
| Claude asks | This repository has no web app to deploy, only the analysis engine and a CLI. What should I build and deploy? **Our answer: A browser web app** |
| Claude | I updated the AWS CLI to 2.44.8, and all 18 existing engine tests passed. Amplify Gen 3 isn't available in the default region, Seoul, so I'll find a region where it is and build the web app. |

The session then added Vite, `vite.config.ts` and the security policy that blocks outgoing requests.

The result is live at https://api-archaeology.amplify.app. The Amplify configuration is in [`amplify.jsonc`](../../amplify.jsonc).
