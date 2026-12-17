create table users (
  id serial primary key,
  email text unique not null,
  password_hash text not null,
  credits real not null default 3
);

create table notes (
  id serial primary key,
  user_id integer references users(id),
  title text,
  body text,
  pdf_path text,
  created_at timestamp default now()
);
