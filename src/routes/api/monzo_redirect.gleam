import api.{type Request, type Response}
import gleam/javascript/promise.{type Promise}
import gleam/option.{Some}
import site/login_state
import site/monzo_oauth

pub fn handle(request: Request) -> Promise(Response) {
  promise.resolve(case api.query(request, "platform") {
    Some("monzo") -> {
      let state = login_state.new()
      api.redirect(monzo_oauth.url(state))
      |> login_state.remember(monzo_oauth.state_cookie, state)
    }
    _ -> api.redirect("/oauth/error")
  })
}
