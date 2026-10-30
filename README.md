# Classroom

A server-backed quiz and assignment app with teacher/student accounts, class enrollment, persistent quiz attempts, protected uploads, grading, and CSV export.

## Run locally on Windows

1. Install Python 3.12 or newer from [python.org](https://www.python.org/downloads/) and enable **Add python.exe to PATH**.
2. Double-click `run.bat`. It creates a local virtual environment, installs the dependencies, creates the SQLite database tables, and starts the app.
3. In a separate PowerShell window in this folder, create the first teacher account:

   ```powershell
   .venv\Scripts\python.exe manage.py createsuperuser
   ```

   The teacher account is created through Django's administrator account command. Use it to sign in at [http://127.0.0.1:8000/](http://127.0.0.1:8000/).
4. Students can register from the sign-in page. Create a class as the teacher and share its join code with students.

The local database is `classroom.sqlite3`; uploaded files are stored under `uploads/`. Keep regular backups of both.

## Features

- Server-side sign-in, Django password hashing, CSRF protection, and role-based access.
- Teachers create classes and quizzes with multiple-choice, short-answer, essay, and upload questions.
- Draft quizzes can be edited. Publishing locks the question set so it cannot change underneath student attempts.
- Maximum attempts, due dates, server-enforced time limits, and enrollment checks.
- Answers autosave to the server and restore when students resume an in-progress attempt. Expired attempts are submitted using the last saved responses.
- Multiple-choice and exact-match short answers are automatically graded. Teachers grade written answers and leave per-question feedback.
- CSV grade export. Student files are limited to JPG, PNG, WebP, or PDF and 8 MB each; downloads require an authorized class account.
- Responsive interface for phone and desktop browsers.

## Production setup

The app supports PostgreSQL through `DATABASE_URL` and private S3-compatible file storage. Configure these in the hosting provider's secret/environment settings; never commit production secrets. Use a managed PostgreSQL database and private object-storage bucket for production. The development runserver and SQLite database are for local use only.

Required production settings:

- `DEBUG=0`
- `SECRET_KEY`: a long, unique, randomly generated secret
- `ALLOWED_HOSTS`: comma-separated deployed hostnames. On Vercel, the deployment and production hostnames supplied by Vercel are also allowed automatically.
- `DATABASE_URL`: PostgreSQL connection URL
- `AWS_STORAGE_BUCKET_NAME` and `AWS_S3_REGION_NAME`: optional private S3 bucket for uploaded work; provide credentials through the host's IAM role or standard AWS credential environment
- `TIME_ZONE`: IANA time zone, for example `America/Los_Angeles`
- HTTPS termination and secure host configuration at the deployment provider. Set `TRUST_X_FORWARDED_PROTO=1` only if your trusted proxy supplies the `X-Forwarded-Proto` header. The optional `SECURE_HSTS_PRELOAD=1` should only be enabled when you intentionally want the deployed domain to be considered for browser HSTS preload.

Set provider secrets from [.env.example](./.env.example). Run database migrations as a release step with `python manage.py migrate`. Vercel detects Django from `manage.py` and automatically runs `collectstatic` to serve static assets from its CDN; do not override this with a legacy `builds` configuration. On other hosts, run `python manage.py collectstatic`; WhiteNoise serves the resulting hashed static files. Start the production WSGI application with `gunicorn classroom_project.wsgi:application`. Use `python manage.py check --deploy` to review Django deployment settings. Do not expose `uploads/` or the database file as public static content.

The built-in teacher registration is intentionally closed: a site administrator provisions teachers. Public sign-up always creates a student account.
