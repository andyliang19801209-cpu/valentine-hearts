// /c/:code -> serve the calendar page (code is read from the URL by app.js)
export async function onRequest(context) {
  const url = new URL(context.request.url);
  url.pathname = "/calendar.html";
  return context.env.ASSETS.fetch(new Request(url.toString(), context.request));
}
