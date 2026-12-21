# Deploy

Cometflow can publish a folder to Vercel or Cloudflare Pages. The deploy uses your own account token. Cometflow has no paid API and stores nothing on its own servers.

## Tokens

Open **Settings → Deploy**.

### Vercel

1. Open https://vercel.com/account/tokens.
2. Create a token with permission to deploy projects.
3. Paste it into Cometflow and press **Save**, then **Verify**.

Verify makes one small API call to Vercel and shows your account name on success.

### Cloudflare Pages

1. Open https://dash.cloudflare.com/profile/api-tokens.
2. Create a token with **Account → Cloudflare Pages → Edit**.
3. Paste it into Cometflow and press **Save**, then **Verify**.

Verify makes one small API call to Cloudflare and shows your account email on success.

Tokens are stored encrypted with the operating system secure storage. The UI shows only the last four characters.

## Deploying

Open **Deploy** in the activity bar.

1. Choose the provider.
2. Choose the folder. The open workspace folder is the default.
3. Enter a project name.
4. Press **Deploy**.

Cometflow uploads the static output folder if the project has one (`dist`, `build`, or `out`). Otherwise it uploads the selected folder as-is. The UI says which folder is being uploaded.

Nothing is deployed until you press **Deploy**. There is no auto-deploy on save.

## Progress states

Each deploy reports one of these states:

- **Preparing**: reading the folder and preparing the project.
- **Uploading**: sending files to the provider.
- **Building**: the provider is building or deploying.
- **Ready**: the deploy is live. The live URL is shown.
- **Failed**: the deploy failed. The provider's error message is shown, and a **Retry** button is available.

A failed deploy never leaves the view stuck. It always ends in Ready or Failed.