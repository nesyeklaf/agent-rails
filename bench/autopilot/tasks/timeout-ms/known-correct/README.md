# client

`load(overrides)` returns the settings, defaults first:

- `host`: the server's host, `localhost` by default.
- `port`: the server's port, 8080 by default.
- `timeoutMs`: how long a request may take, in milliseconds; 30000 (30 seconds) by default.

`requestOptions(overrides)` turns the settings into the options for one request.
