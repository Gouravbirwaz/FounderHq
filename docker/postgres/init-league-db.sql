SELECT 'CREATE DATABASE league_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'league_db')\gexec
