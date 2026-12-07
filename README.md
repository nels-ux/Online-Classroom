# Classroom

A classroom learning platform with a Next.js/Supabase activities portal and a legacy Django quiz app.

## Next.js + Supabase classroom

This repository now also includes a responsive Next.js App Router application backed by Supabase. The Next.js app is the recommended starting point for the teacher activity dashboard and student assessment portal below; the original Django quiz app and its Windows launcher remain available.

### Run the Next.js app locally

1. Install Node.js 20.9 or newer.
2. Create a Supabase project. In **Project Settings → API**, copy the project URL and the publishable/anon key.
3. In the Supabase **SQL Editor**, run [`supabase/schema.sql`](./supabase/schema.sql). It creates the profile, activity, and submission tables, role-safe policies, private upload buckets, and Storage policies.
4. Copy `.env.local.example` to `.env.local` and add the project URL and publishable/anon key. These two `NEXT_PUBLIC_` values are intended for the browser; **never put a Supabase service-role key in a `NEXT_PUBLIC_` variable or commit it to source control**.
5. Install and start the app:

   ```powershell
   npm install
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).
6. Create an account from the sign-in page. Public sign-up always creates a student account. To provision a teacher, first have that person create an account, then run this in the Supabase SQL Editor using their exact email:

   ```sql
   update public.profiles
   set role = 'teacher'
   where id = (select id from auth.users where email = 'teacher@school.edu');
   ```

   The teacher can then sign out and back in to load the teacher dashboard. Teacher role changes are not exposed through the browser API.

### Before deploying to GitHub and Vercel

- Run `npm run typecheck` and `npm run build`.
- Push the source (including `supabase/schema.sql`) to a GitHub repository. `.env.local` is ignored; do not commit credentials.
- Import the repository in Vercel as a **Next.js** project and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in its Environment Variables for Preview and Production. The legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is also accepted. Do not configure a service-role key for this client-side app.
- In Supabase **Authentication → URL Configuration**, set the production Site URL and add `http://localhost:3000/**` plus your Vercel preview/production callback URLs to Redirect URLs. Disable email confirmation only if that is an intentional school policy.
- In Supabase **Storage**, confirm that `activity-attachments` and `student-submissions` are private buckets and retain the policies created by the SQL script. Do not make student work publicly readable.
- Restrict sign-ups, configure email delivery, and promote only trusted accounts to teacher. Review the project’s database backups and retention settings before real student data is stored.
- Redeploy after changing Vercel environment variables. The SQL script requires the Supabase-provided `storage` schema and Storage service.

The client uses only the Supabase project URL and publishable/anon key. Authentication, row access, teacher grading rights, and private file reads/writes are enforced by Supabase Auth, RLS, and Storage policies.

### Next.js scripts

```powershell
npm run dev
npm run typecheck
npm run build
npm start
```

## Run the legacy Django app locally on Windows

1. Install Python 3.12 or newer from [python.org](https://www.python.org/downloads/) and enable **Add python.exe to PATH**.
2. Double-click `run.bat`. It creates a local virtual environment, installs the dependencies, creates the SQLite database tables, and starts the app.
3. In a separate PowerShell window in this folder, create the first teacher account:

   ```powershell
   .venv\Scripts\python.exe manage.py createsuperuser
   ```

   The teacher account is created through Django's administrator account command. Use it to sign in at [http://127.0.0.1:8000/](http://127.0.0.1:8000/).
4. Students can register from the sign-in page. Create a class as the teacher and share its join code with students.

### Open the app on another device on your Wi-Fi

The Windows launcher binds the development server to the computer's network interfaces. Find the computer's current local IPv4 address with `ipconfig`, then on a phone/tablet connected to the same Wi-Fi open `http://<IPv4-address>:8000/` (for example `http://192.168.1.62:8000/`). The address can change if the router assigns a new one. Keep the computer and server on while using the app. If Windows Firewall prompts when Python runs, allow it only on **Private networks**; if it does not prompt, create/enable a private-network firewall rule for TCP port 8000. Do not configure router port forwarding or expose Django's development server to the public internet. For access outside your Wi-Fi, deploy the app behind HTTPS to a production hosting provider instead.

The local database is `classroom.sqlite3`; uploaded files are stored under `uploads/`. Keep regular backups of both.

## Legacy Django features

- Server-side sign-in, Django password hashing, CSRF protection, and role-based access.
- Teachers create classes and quizzes with multiple-choice, short-answer, essay, and upload questions.
- Draft quizzes can be edited. Publishing locks the question set so it cannot change underneath student attempts.
- Maximum attempts, due dates, server-enforced time limits, and enrollment checks.
- Answers autosave to the server and restore when students resume an in-progress attempt. Expired attempts are submitted using the last saved responses.
- Multiple-choice and exact-match short answers are automatically graded. Teachers grade written answers and leave per-question feedback.
- CSV grade export. Student files are limited to JPG, PNG, WebP, or PDF and 8 MB each; downloads require an authorized class account.
- Responsive interface for phone and desktop browsers.

## Legacy Django production setup

The app supports PostgreSQL through `DATABASE_URL` and private S3-compatible file storage. Configure these in the hosting provider's secret/environment settings; never commit production secrets. Use a managed PostgreSQL database and private object-storage bucket for production. The development runserver and SQLite database are for local use only.

Required production settings:

- `DEBUG=0`
- `SECRET_KEY`: a long, unique, randomly generated secret
- `ALLOWED_HOSTS`: comma-separated deployed hostnames. On Vercel, the deployment and production hostnames supplied by Vercel are also allowed automatically.
- `DATABASE_URL`: PostgreSQL connection URL
- `AWS_STORAGE_BUCKET_NAME` and `AWS_S3_REGION_NAME`: optional private S3 bucket for uploaded work; provide credentials through the host's IAM role or standard AWS credential environment
- `TIME_ZONE`: IANA time zone, for example `America/Los_Angeles`
- HTTPS termination and secure host configuration at the deployment provider. Set `TRUST_X_FORWARDED_PROTO=1` only if your trusted proxy supplies the `X-Forwarded-Proto` header. The optional `SECURE_HSTS_PRELOAD=1` should only be enabled when you intentionally want the deployed domain to be considered for browser HSTS preload.

Set provider secrets from [.env.example](./.env.example). These settings apply only when deploying the legacy Django app. Run migrations with `python manage.py migrate`; on Django-capable hosts, run `python manage.py collectstatic`, start `gunicorn classroom_project.wsgi:application`, and use `python manage.py check --deploy`. The repository root deploys as the Next.js app on Vercel; follow the Supabase checklist above for that deployment. Do not expose `uploads/` or the database file as public static content.

The built-in teacher registration is intentionally closed: a site administrator provisions teachers. Public sign-up always creates a student account.
