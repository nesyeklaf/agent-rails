# client

`load(overrides)` returns the settings, defaults first:

- `host`: the server's host, `localhost` by default.
- `port`: the server's port, 8080 by default.
- `timeoutSecs`: how long a request may take, in seconds; 30 by default.

`requestOptions(overrides)` turns the settings into the options for one request.
