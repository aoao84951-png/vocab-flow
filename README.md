This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.


## Firebase storage migration

VOCA uses Cloud Firestore in `voca-c01dc` / `asia-northeast3` when
`NEXT_PUBLIC_VOCAB_STORAGE=firestore`. Without that switch the existing Supabase
connection remains available for rollback. Set the five `NEXT_PUBLIC_FIREBASE_*`
configuration values used by `lib/firebaseClient.ts` and `FirebaseAccess.tsx`.
The owner account is enforced by `firestore.rules`, not just by the login screen.

The server needs `FIREBASE_SERVICE_ACCOUNT_JSON` as a sensitive environment
variable for the Azure audio cache and transactional monthly usage ledger.
Keep the existing Google and Azure speech environment variables. Never expose
administrator credentials through a `NEXT_PUBLIC_` variable.

The folder/word JSON is preserved without restructuring. The initial verified
snapshot remains immutable under `vocab_versions`; subsequent saves atomically
update `vocab/state` and `vocab_live`. A checksum validates every read and save.
Updates compare the loaded revision so another device's edits are never silently
overwritten. Failed loads cannot create an empty replacement. On save failure,
the UI offers a download of the unsaved in-memory contents. Current atomic saves
support a serialized JSON payload up to 4 MiB; larger data requires extending the
storage adapter before that limit is reached.

Migration tools (Node 24+) only read Supabase:

```sh
node --env-file=.env.local scripts/migrate-vocab-firebase.mjs --copy
node --env-file=.env.local scripts/migrate-vocab-firebase.mjs --activate VERIFIED_VERSION
node --env-file=.env.local scripts/migrate-azure-firebase.mjs
node --env-file=.env.local scripts/verify-vocab-firebase.mjs
node --test tests/vocabMigration.test.cjs tests/azureFirebaseStore.test.cjs tests/azureBudget.test.cjs
```

Activation refuses to overwrite an existing Firebase pointer. Both migration
tools write private backups and verification reports to `$HOME/vocab-flow-backups`.
Administrator key files are kept outside the repository in
`$HOME/.config/vocab-flow`. The Azure migration never lowers an existing usage
counter and verifies all copied audio bytes.

The Supabase project also serves other apps (`ox_data` and `law_articles`).
**Do not delete the project or those tables as part of the VOCA migration.**
Keep its existing data for recovery. Users should refresh any previously open
VOCA windows after cutover and sign in to the Firebase-backed app.
