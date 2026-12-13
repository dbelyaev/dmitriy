# dmitriy

Personal website: a starfield on a `<canvas>` with a random quote on top.
Plain HTML/CSS/JS, no build step.

## Run locally

`quotes.json` is loaded with `fetch`, so serve the folder over HTTP
(opening `index.html` via `file://` won't load quotes):

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Quotes

Add entries to `quotes.json`:

```json
{
  "text": "Deleted code is debugged code.",
  "author": "Jeff Sickel",
  "link": "https://example.com/optional"
}
```

- `text` and `author` are required, non-empty strings.
- `link` is optional and must be `http(s)`. If set, the author becomes a link.

CI validates this file on every PR.
