# Shared by the backup scripts. pg_dump and psql do not know SQLAlchemy's "+psycopg".
URL=$(printf %s "$DATABASE_URL" | sed 's/^postgresql+psycopg:/postgresql:/')
# The same server, another database.
other_database() {
  printf %s "$URL" | sed -E "s#^([a-z]+://[^/]+/)[^?]*#\\1$1#"
}
