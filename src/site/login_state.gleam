//// The `state` in an OAuth login. We keep a copy in a cookie and check it when
//// the user comes back, so nobody can finish a login they didn't start.

import api.{type Request, type Response}
import gleam/option.{None, Some}
import site/cookie
import site/date

const lifetime_ms = 3_600_000

@external(javascript, "./login_state_ffi.ts", "create")
pub fn new() -> String

/// Keep `state` in the cookie called `name`.
pub fn remember(response: Response, name: String, state: String) -> Response {
  response
  |> api.with_header(
    "Set-Cookie",
    cookie.set(name, state, expires: date.now() + lifetime_ms),
  )
}

pub fn forget(response: Response, name: String) -> Response {
  response
  |> api.with_header("Set-Cookie", cookie.set(name, "", expires: 0))
}

/// Whether the `state` in the query is the one we kept.
pub fn matches(request: Request, name: String) -> Bool {
  case api.query(request, "state"), api.cookie(request, name) {
    Some(""), _ | None, _ -> False
    sent, kept -> sent == kept
  }
}
