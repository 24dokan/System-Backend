# Serving the site under a path (`https://24dokan.com/exporters`)

Normally the site lives at the root of its own address (`https://app.24dokan.com`). This guide is for when it has to
live at a **path of another site** instead, for example `https://24dokan.com/exporters`, where `24dokan.com` is already
used by something else on a different server.

It works like this:

```
visitor ──▶ 24dokan.com (the other server) ──/exporters/*──▶ app.24dokan.com (this server) ──▶ the shop
```

The other server only forwards. The shop itself is built to live under `/exporters`, so its pages, pictures, sign-in
cookie and API calls all carry that prefix. Nothing about the other site changes, apart from one forwarding rule.

Do the two parts in this order. **Part 1 is on this server and can be tested on its own before anyone touches the other
one.**

## Part 1: this server

Sign in as `dokan` and go to the project folder:

```bash
cd /opt/24dokan
git pull
```

**1. Tell it the path.** Add one line to `.env`:

```bash
echo 'BASE_PATH=/exporters' >> .env
```

**2. Check the proxy settings before they go live.** A mistake here would take the site down, so this checks the file
first. It should print `Valid configuration`:

```bash
docker run --rm -e DOMAIN=app.24dokan.com -e TRUSTED_PROXIES=127.0.0.1 \
  -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2 caddy validate --config /etc/caddy/Caddyfile
```

**3. Rebuild and restart.** The website is fixed to its path when it is built, so it has to be built again, and so does
the API (it writes the sign-in cookie). About 10 to 15 minutes, in the background:

```bash
nohup sh -c 'docker compose -f docker-compose.prod.yml build api web && docker compose -f docker-compose.prod.yml up -d' > ~/build.log 2>&1 &
```

Watch it with `tail -n 5 ~/build.log`. It is done when `pgrep -f "compose.*build" || echo finished` says `finished`.

**4. Test it on this server first.** Open **https://app.24dokan.com/exporters** (do a hard refresh with Ctrl+Shift+R).
It should be the shop, and this should all work:

- Pictures show, and the home page has no error.
- `/exporters/login` opens, and you can sign in.
- **Reload the page while signed in.** You must stay signed in. (This is the sign-in cookie. If you are signed out on every
  reload, the API was not rebuilt or `BASE_PATH` did not reach it.)
- Opening `https://app.24dokan.com/` on its own now sends you to `/exporters`.
- Uploading a product picture works.

Everyone who was signed in is signed out once, because the sign-in cookie moved to a new path. That is expected.

## Part 2: the other server (the one that serves `24dokan.com`)

This is a change for **whoever manages that server**, and it should not be made by anyone else. It is a web server
setting, not a change to the site. If it runs nginx, add this inside the `server { ... }` block for `24dokan.com`:

```nginx
# The shop. Everything under /exporters is passed to the other server, path included.
location = /exporters { return 301 /exporters/; }
location /exporters/ {
    proxy_pass https://app.24dokan.com;
    proxy_ssl_server_name on;
    proxy_set_header Host app.24dokan.com;

    # The real visitor address. Set, never appended to, so a visitor cannot make one up.
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;

    client_max_body_size 12m;      # picture uploads
    proxy_read_timeout 60s;
}
```

Then they test the file and reload (`nginx -t && systemctl reload nginx`). Nothing that already works on `24dokan.com`
is affected, because the rule only matches addresses that start with `/exporters`.

**Last, on this server:** tell Caddy to trust that server's address as the one that may report real visitor addresses.
Without this, every visitor looks like the other server, and the login limits (which count attempts per visitor) would
treat everyone as one person. Use the address the other server connects from (its public address):

```bash
cd /opt/24dokan
echo 'TRUSTED_PROXIES=THE.OTHER.SERVER.IP' >> .env
docker compose -f docker-compose.prod.yml up -d
```

Then open **https://24dokan.com/exporters** and run the same checks as in step 4.

## Going back

Delete the `BASE_PATH` line from `.env`, run the build from step 3 again, and the site is back at the root of
`app.24dokan.com`. The other server's rule can then be removed.

## Things worth knowing

- **Cookies and the address bar.** The site now belongs to two addresses (`app.24dokan.com/exporters` and
  `24dokan.com/exporters`). Each keeps its own sign-in, which is normal. Give people only the one.
- **Search engines.** Give out only `24dokan.com/exporters`, and the other address stays unknown.
- **If it breaks after the other server's rule goes in:** remove the rule and reload. The shop keeps working at
  `app.24dokan.com/exporters` on its own.
