<p align="center"><img src="public/assets/logo.svg" width="72" alt="QWiQ"></p>

# QWiQ · Shopping assistant and marketplace

[Live storefront](https://qwiq-iota.vercel.app/) · [Image credits](public/image-credits.html) · [Marketplace guide](MARKETPLACE.md)

QWiQ is a full-stack shopping demo built with FastAPI, PostgreSQL and browser JavaScript. Search 221 products across 27 categories, assemble an outfit within a budget, or follow a simulated delivery from dispatch to your selected entrance.

## Try it

- Search for **mobiles under 10000**. The brand menu follows the results.
- Ask **Suggest a full black outfit under ₹7,000**. The assistant checks the combined cost of the pieces.
- Choose a delivery pin, place a demo order and open **My orders → Track order**. No money changes hands.

## Run locally

Use Python 3.12 and Node.js 22 or later. The bundled catalogue and guest checkout run without cloud credentials.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
node import-photos.cjs --local
python run_local.py
```

Open [localhost:8000](http://127.0.0.1:8000). To exercise account features, copy `.env.example` to `.env` and configure a separate development database. Keep credentials outside version control.

## How tracking works

Demo orders use the placement time, so closing the page does not reset progress. Packing and pickup take 15 seconds, followed by a 30-minute accelerated journey. Each order has a repeatable dispatch point. With permission, OSRM receives rounded endpoints and returns a driving route. Green marks the completed section and red marks the remaining distance.

A dashed line indicates an estimated position when routing is unavailable or disabled. A reported courier checkpoint overrides simulated movement. The shop does not provide a live courier service. Map tiles come from OpenStreetMap.

## Project map

| Location | Contents |
| --- | --- |
| [public](public/) | Storefront, staff dashboard, search, map, local photos and offline resources |
| [api/index.py](api/index.py) | FastAPI entry point and request routing |
| [agent.py](agent.py) | Catalogue matching, outfit selection and shopping actions |
| [commerce.py](commerce.py) and [tracking.py](tracking.py) | Checkout, saved addresses and order-scoped locations |
| [tests](tests/) | Browser logic, account isolation, checkout and tracking regression tests |
| [android](android/) | Optional launcher builder and verifier for the hosted storefront |

## Verification and deployment

Run `sh scripts/check.sh` inside the virtual environment. GitHub Actions runs the same checks on pushes and pull requests. Tests use disposable data and simulated external responses.

For Vercel, import the repository and configure environment variables before enabling cloud accounts. Review [authentication](AUTHENTICATION.md) and [deployment configuration](vercel.json). Google sign-in requires a client ID and registered web origin. Owner enrollment requires an explicit server-side email. Do not point development builds at a production database.

## Media and limitations

Prices, ratings, stock, product variants and delivery events are examples. Some photos and 3D models are representative. See the [photo inventory](installed-photos.json) and [source credits](public/exact-photo-credits.json). Product images, videos and trademarks belong to their respective owners. Check usage rights before redistribution or commercial use.
