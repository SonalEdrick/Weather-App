# Weather App (HTML/CSS/JS)

A simple, responsive weather app that uses the OpenWeatherMap API to display current conditions for a city.

Features
- City input + Submit button
- Use my location (geolocation) to fetch nearest city
- Current temperature (C/F), description, icon
- Feels like, humidity, wind speed (units switch with C/F)
- 5-day forecast aggregated by day
- Loading state and helpful error messages
- Responsive and accessible UI

Quick start
1) Get a free API key at https://openweathermap.org/api
2) Open `config.js` and set `apiKey` to your key (or pass it via URL like `index.html?apiKey=YOUR_KEY`)
3) Open `index.html` in a browser (double-click or use any static server)

Accuracy improvements
- City names are geocoded to precise coordinates and weather is fetched by lat/lon.
- Forecast uses the 3-hourly data, summarized per day and selecting an icon/description closest to midday.
- Units are requested directly from the API (metric/imperial) instead of converting in the client.

Usage tips
- You can also store the key via URL param once: `index.html?apiKey=YOUR_KEY` — it will be saved in localStorage for future loads.
- To auto-search a city on load, add it as a hash: `index.html#London`.

Notes
- The app uses the OpenWeatherMap Current Weather Data endpoint: `https://api.openweathermap.org/data/2.5/weather?q={city}&appid={API_KEY}`. Temperatures are converted from Kelvin to Celsius in the client.
- If deploying publicly, follow OpenWeatherMap terms and secure your key (e.g., via a backend proxy). For learning/demo, a client-only key is fine.
