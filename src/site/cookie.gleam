import gleam/list
import gleam/string
import site/date
import site/env

/// A `Set-Cookie` value: HTTP-only, site-wide, secure outside development.
///
/// It's `Lax` because `Strict` cookies aren't sent when another site, like the
/// one you log in with, sends you back here.
pub fn set(name: String, value: String, expires expires: Int) -> String {
  [
    name <> "=" <> value,
    "Path=/",
    "Expires=" <> date.http(expires),
    "HttpOnly",
    ..list.append(
      case env.is_development() {
        True -> []
        False -> ["Secure"]
      },
      ["SameSite=Lax"],
    )
  ]
  |> string.join("; ")
}
