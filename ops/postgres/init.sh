#!/bin/sh
# Image postgres chạy file này đúng một lần, khi thư mục dữ liệu còn trống.
# App dùng user "roombook" riêng, không dùng tài khoản quản trị "postgres".
set -eu
psql -v ON_ERROR_STOP=1 -v password="$APP_DB_PASSWORD" -U postgres <<'SQL'
CREATE ROLE roombook LOGIN PASSWORD :'password';
CREATE DATABASE roombook OWNER roombook;
SQL
