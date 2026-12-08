# Sabrina — Instagram Direct webhook (starter)

Node.js/Express service for receiving Instagram Messaging webhooks, generating a short reply with the OpenAI Responses API, and sending it through the Instagram API with Instagram Login.

## Important before deploying
- This is a **starter integration**, not a verified production deployment.
- It assumes the Meta app uses **Instagram API with Instagram Login** (`graph.instagram.com`) as indicated by the setup path discussed. Confirm the exact API/login product and endpoint against the app's current Meta documentation before going live.
- The free Render instance may sleep. In-memory conversation history and de-duplication are lost on restart/sleep. Add persistent storage and operational monitoring before relying on this for business-critical customer support.
- Add human handoff, moderation, business-specific FAQs/policies, rate limiting, and stronger observability before production.
- Instagram messaging is subject to Meta's messaging window and platform policies. Only reply to users who have initiated an eligible conversation; do not use this for unsolicited messaging.

## Local run
1. Install Node.js 20+.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill values.
4. Run `npm start`.
5. Expose the local service with a trusted HTTPS tunnel for Meta webhook testing, or deploy to Render.

## Render settings
- Create a **Web Service** from a Git repository containing these files.
- Runtime: Node.
- Build command: `npm install`
- Start command: `npm start`
- Add environment variables from `.env.example` in Render's Environment settings. Never commit `.env` or paste secrets into chat.
- Health check path: `/health`
- After deployment, use `https://YOUR-SERVICE.onrender.com/webhook` as the Meta Callback URL.
- Use the exact same value configured as `WEBHOOK_VERIFY_TOKEN` in Render as Meta's Verify Token.

## Environment variables
- `OPENAI_API_KEY`: API key from the OpenAI Platform (separate from a ChatGPT subscription).
- `OPENAI_MODEL`: model available to the API project; default shown is `gpt-6.2-astra`. Change if that model is not enabled for the account.
- `INSTAGRAM_ACCESS_TOKEN`: Instagram user access token with `instagram_business_basic` and `instagram_business_manage_messages`.
- `INSTAGRAM_ACCOUNT_ID`: Instagram professional account ID expected by the Instagram Login Send API.
- `META_APP_SECRET`: App Secret from Meta app settings, used to validate `X-Hub-Signature-256`.
- `WEBHOOK_VERIFY_TOKEN`: any long random string you create; it is not the Instagram access token.
- `GRAPH_API_VERSION`: Graph API version enabled for the Meta app; default `v27.0` based on the version shown in the user's screenshot. Verify it is supported for the app.

## Meta webhook setup
1. Deploy the service first.
2. In Meta's Instagram API webhook configuration, set Callback URL to `https://YOUR-SERVICE.onrender.com/webhook`.
3. Set Verify Token to the exact `WEBHOOK_VERIFY_TOKEN` value in Render.
4. Complete Meta's verification handshake and subscribe the Instagram `messages` webhook field for the app/account as required by the current Meta setup.
5. Test with a message sent from a different Instagram account.

## Notes
The code intentionally does not log message text or secrets. It currently handles text messages only. Attachments, voice messages, images, human handoff workflows, durable memory, and business-specific knowledge retrieval are not implemented yet.
