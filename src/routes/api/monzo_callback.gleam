import api.{type Request, type Response}
import gleam/javascript/promise.{type Promise}
import gleam/option.{Some}
import site/cookie
import site/date
import site/login_state
import site/monzo_oauth

pub fn handle(request: Request) -> Promise(Response) {
  case
    api.query(request, "platform"),
    api.query(request, "code"),
    login_state.matches(request, monzo_oauth.state_cookie)
  {
    Some("monzo"), Some(code), True -> {
      use client <- promise.map(monzo_oauth.exchange(code))
      api.redirect("/monzo/dashboard")
      |> api.with_header(
        "Set-Cookie",
        cookie.set(
          "monzo_token",
          monzo_oauth.session_token(client),
          expires: date.now() + date.day_ms,
        ),
      )
      |> login_state.forget(monzo_oauth.state_cookie)
    }
    _, _, _ -> promise.resolve(api.redirect("/oauth/error"))
  }
}
