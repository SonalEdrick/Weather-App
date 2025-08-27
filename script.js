(function() {
  'use strict';

  // Utility selectors
  const qs = (sel, el = document) => el.querySelector(sel);
  const qid = id => document.getElementById(id);

  // Form and controls
  const form = qid('search-form');
  const cityInput = qid('city-input');
  const submitBtn = qid('submit-btn'); // "Submit" button inside the search form
  const locBtn = qid('loc-btn');       // "Use my location" button that triggers geolocation
  const message = qid('message');      // Status/info/error messages area
  const result = qid('result');        // Current weather result section

  // Current weather fields
  const locationEl = qid('location');
  const descriptionEl = qid('description');
  const iconEl = qid('icon');
  const tempEl = qid('temp');
  const tempUnitEl = qid('temp-unit');
  const precipEl = qid('precip');
  const precipUnitEl = qid('precip-unit');
  const humidityEl = qid('humidity');
  const windEl = qid('wind');
  const windUnitEl = qid('wind-unit');

  // Autocomplete suggestions container
  const suggestionsEl = qid('suggestions');

  // Forecast elements
  const forecastSection = qid('forecast');
  const forecastGrid = qid('forecast-grid');

  // Unit toggle buttons in header
  const unitBtnC = qid('unit-c'); // Switches to metric units (°C, mm, m/s)
  const unitBtnF = qid('unit-f'); // Switches to imperial units (°F, in, mph)

  // Holds the coordinates used for the most recent successful fetch
  let currentCoords = null; // { lat, lon }

  // Config injected via config.js or URL (?apiKey=)
  const config = window.WEATHER_APP_CONFIG || {};

  // Allow apiKey via ?apiKey= or localStorage fallback
  const urlParams = new URLSearchParams(window.location.search);
  const apiKeyFromUrl = urlParams.get('apiKey');
  if (apiKeyFromUrl) {
    localStorage.setItem('weather_api_key', apiKeyFromUrl);
  }
  const apiKey = (apiKeyFromUrl || config.apiKey || localStorage.getItem('weather_api_key') || '').trim();

  /**
   * Update the message area with text and a visual type.
   * @param {string} text - Message to display.
   * @param {('info'|'error')} [type='info'] - Style variant for the message.
   */
  function setMessage(text, type = 'info') {
    message.textContent = text;
    message.classList.remove('hidden');
    message.style.background = type === 'error' ? '#fee2e2' : '#f1f5f9';
    message.style.color = type === 'error' ? '#7f1d1d' : '#0b1220';
  }

  /** Hide and clear the message area. */
  function clearMessage() {
    message.textContent = '';
    message.classList.add('hidden');
  }

  /**
   * Enable/disable the submit and location buttons and reflect loading state.
   * Affects:
   *  - #submit-btn (Submit)
   *  - #loc-btn (Use my location)
   * @param {boolean} isLoading
   */
  function toggleLoading(isLoading) {
    submitBtn.disabled = isLoading;
    locBtn && (locBtn.disabled = isLoading);
    submitBtn.textContent = isLoading ? 'Loading…' : 'Submit';
  }

  /** Build a URL to an OpenWeatherMap icon image. */
  function buildIconUrl(icon) {
    return `https://openweathermap.org/img/wn/${icon}@2x.png`;
  }

  // Units handling
  const UNIT_KEY = 'weather_units';
  let units = (localStorage.getItem(UNIT_KEY) || 'metric'); // 'metric' or 'imperial'

  /**
   * Update UI to reflect the current unit system (metric/imperial).
   * Syncs aria-pressed on the unit buttons and the unit labels in the UI.
   */
  function updateUnitButtons() {
    const isMetric = units === 'metric';
    unitBtnC.setAttribute('aria-pressed', String(isMetric));
    unitBtnF.setAttribute('aria-pressed', String(!isMetric));
    tempUnitEl.textContent = isMetric ? '°C' : '°F';
    precipUnitEl.textContent = isMetric ? 'mm' : 'in';
    windUnitEl.textContent = isMetric ? 'm/s' : 'mph';
  }

  /** Persist and apply a new unit preference. */
  function setUnits(nextUnits) {
    units = nextUnits;
    localStorage.setItem(UNIT_KEY, units);
    updateUnitButtons();
  }

  // Initialize unit labels on first load
  updateUnitButtons();

  /**
   * Fetch weather for a free-text city query by geocoding first.
   * Also tries to set a city background photo once coordinates are known.
   * @param {string} q - City name, e.g., "London".
   * @returns {Promise<{current: object, forecast: object}>}
   */
  async function fetchWeatherByQ(q) {
    const coords = await geocodeCity(q);
    // set a nice background while we know the intended city name
    setCityBackground(coords.lat, coords.lon, coords.name).catch(() => {});
    return fetchWeatherByCoords(coords.lat, coords.lon);
  }

  /**
   * Fetch current and 5-day forecast data for given coordinates.
   * @param {number} lat
   * @param {number} lon
   * @returns {Promise<{current: object, forecast: object}>}
   */
  async function fetchWeatherByCoords(lat, lon) {
    if (!apiKey) throw new Error('Missing API key. Add it to config.js or pass ?apiKey=YOUR_KEY');
    const base = config.apiBase || 'https://api.openweathermap.org/data/2.5';
    const params = new URLSearchParams({ lat, lon, appid: apiKey, units });
    const [currentRes, forecastRes] = await Promise.all([
      fetch(`${base}/weather?${params}`, { headers: { 'Accept': 'application/json' } }),
      fetch(`${base}/forecast?${params}`, { headers: { 'Accept': 'application/json' } }),
    ]);

    const handle = async (res) => {
      if (!res.ok) {
        let detail = '';
        try { detail = (await res.json())?.message || ''; } catch { }
        throw new Error(`${res.status} ${res.statusText}${detail ? ` - ${detail}` : ''}`);
      }
      return res.json();
    };

    const [current, forecast] = await Promise.all([handle(currentRes), handle(forecastRes)]);
    currentCoords = { lat, lon };
    return { current, forecast };
  }

  /**
   * Geocode a city string to coordinates using the OpenWeatherMap Geocoding API.
   * @param {string} q
   * @returns {Promise<{lat:number, lon:number, name:string, country:string, state?:string}>}
   */
  async function geocodeCity(q) {
    if (!apiKey) throw new Error('Missing API key. Add it to config.js or pass ?apiKey=YOUR_KEY');
    const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(q)}&limit=1&appid=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to geocode');
    const data = await res.json();
    if (!Array.isArray(data) || !data.length) throw new Error('404 City not found');
    const { lat, lon, name, country, state } = data[0];
    return { lat, lon, name, country, state };
  }

  /**
   * Reverse geocode coordinates to a nearby place name using the OWM reverse geocoding API.
   * @param {number} lat
   * @param {number} lon
   * @returns {Promise<{name:string, country:string, state?:string}>}
   */
  async function reverseGeocode(lat, lon) {
    if (!apiKey) throw new Error('Missing API key. Add it to config.js or pass ?apiKey=YOUR_KEY');
    const url = `https://api.openweathermap.org/geo/1.0/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&limit=1&appid=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to reverse geocode');
    const data = await res.json();
    if (!Array.isArray(data) || !data.length) throw new Error('Location not found');
    const { name, country, state } = data[0];
    return { name, country, state };
  }

  /**
   * Render the current weather card using API data.
   * Populates text and icon fields and ensures the result section is visible.
   * @param {{current: object}} data - Object containing `current` (OWM /weather response)
   */
  function renderCurrent(data) {
    const d = data.current;
    const name = `${d.name || ''}${d.sys?.country ? ', ' + d.sys.country : ''}`;
    const weather = Array.isArray(d.weather) && d.weather.length ? d.weather[0] : null;
    const description = weather?.description ? cap(weather.description) : 'N/A';
    const icon = weather?.icon ? buildIconUrl(weather.icon) : '';

    // Adjust background overlay color based on weather main
    const main = (weather?.main || '').toLowerCase();
    // If we don't yet have any background image (e.g. geosearch failed), set a curated fallback now
    if (!document.body.style.backgroundImage || !document.body.style.backgroundImage.includes('url(')) {
      setFallbackBackground(main);
    }
    let overlay = 'rgba(0,0,0,0.2)';
    if (main.includes('cloud')) overlay = 'rgba(80,80,80,0.25)';
    else if (main.includes('rain') || main.includes('drizzle')) overlay = 'rgba(20,40,80,0.25)';
    else if (main.includes('snow')) overlay = 'rgba(180,180,200,0.25)';
    else if (main.includes('clear')) overlay = 'rgba(20,20,20,0.15)';
    if (document.body.style.backgroundImage) {
      document.body.style.backgroundImage = document.body.style.backgroundImage.replace(/linear-gradient\([^)]*\), /, `linear-gradient(160deg, ${overlay} 0%, ${overlay} 100%), `);
    }

    const temp = d.main?.temp ?? '--';
    const humidity = (d.main?.humidity ?? '--');
    const wind = (d.wind?.speed ?? '--');

    // precipitation: prefer rain["1h"], then snow["1h"], fallback to 0
    let precip = 0;
    if (d.rain && (typeof d.rain['1h'] === 'number')) precip = d.rain['1h'];
    else if (d.snow && (typeof d.snow['1h'] === 'number')) precip = d.snow['1h'];

    // If imperial units, convert mm to inches (1 in = 25.4 mm)
    const isMetric = units === 'metric';
    const precipDisplay = isMetric ? precip : Math.round((precip / 25.4) * 100) / 100;

    locationEl.textContent = name;
    descriptionEl.textContent = description;
    if (icon) { iconEl.src = icon; iconEl.classList.remove('hidden'); }
    else { iconEl.removeAttribute('src'); iconEl.classList.add('hidden'); }

    tempEl.textContent = Math.round(Number(temp));
    precipEl.textContent = Number.isFinite(precipDisplay) ? precipDisplay : '--';
    humidityEl.textContent = humidity;
    windEl.textContent = wind;

    result.classList.remove('hidden');
  }

  /**
   * Turn a list of 3-hour forecasts into daily summaries (min/max and representative icon/desc).
   * Groups by local day using the city's timezone offset.
   * @param {Array<object>} list - OWM /forecast list entries
   * @param {number} [tzOffsetSec=0] - City timezone offset in seconds
   * @returns {Array<{date:string, min:number, max:number, icon:string, description:string}>}
   */
  function groupForecastByDay(list, tzOffsetSec = 0) {
    // Aggregate 3-hour entries into daily summaries around midday in the city's local time
    const byDay = {};
    for (const item of list) {
      const localMs = (item.dt + tzOffsetSec) * 1000; // shift to city local time
      const localDate = new Date(localMs);
      const dayKey = localDate.toISOString().slice(0, 10); // ISO date for local day
      if (!byDay[dayKey]) byDay[dayKey] = [];
      // Store also local hour for midday selection
      byDay[dayKey].push({ ...item, _localHour: new Date(localMs).getUTCHours() });
    }

    const days = Object.keys(byDay).sort();
    const out = [];
    for (const day of days.slice(0, 5)) {
      const items = byDay[day];
      // Choose the entry closest to 12:00 local
      let best = items[0];
      let bestDiff = Infinity;
      for (const it of items) {
        const h = it._localHour;
        const diff = Math.abs(h - 12);
        if (diff < bestDiff) { bestDiff = diff; best = it; }
      }
      const temps = items.map(it => it.main.temp);
      const min = Math.min(...temps);
      const max = Math.max(...temps);
      out.push({
        date: day,
        min: Math.round(min),
        max: Math.round(max),
        icon: best.weather?.[0]?.icon || '',
        description: best.weather?.[0]?.description || '',
      });
    }
    return out;
  }

  /**
   * Render the 5-day forecast grid using grouped daily summaries.
   * @param {{forecast: { list: Array<object>, city?: { timezone?: number } }}} data
   */
  function renderForecast(data) {
    const list = data.forecast?.list || [];
    if (!list.length) { forecastSection.classList.add('hidden'); return; }
    const tzOffset = data.forecast?.city?.timezone || 0;
    const days = groupForecastByDay(list, tzOffset);

    forecastGrid.innerHTML = '';
    for (const day of days) {
      const el = document.createElement('div');
      el.className = 'forecast__item';
      const d = new Date(day.date);
      const dayName = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      const iconUrl = day.icon ? buildIconUrl(day.icon) : '';
      el.innerHTML = `
        <img class="forecast__icon" alt="" src="${iconUrl}" />
        <p class="forecast__day">${dayName}</p>
        <p class="forecast__temp">${day.min}–${day.max}${units === 'metric' ? '°C' : '°F'}</p>
      `;
      forecastGrid.appendChild(el);
    }
    forecastSection.classList.remove('hidden');

  }

  /** Capitalize each word boundary in a string. */
  function cap(str) {
    return str.replace(/\b\w/g, c => c.toUpperCase());
  }

  // Curated fallback images for key conditions when city background is not available
  function setFallbackBackground(main) {
    const m = (main || '').toLowerCase();
    const fallbacks = {
      clear: [
        'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?q=80&w=1600&auto=format&fit=crop',
        'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?q=80&w=1600&auto=format&fit=crop'
      ],
      clouds: [
        'https://images.unsplash.com/photo-1500382017468-9049fed747ef?q=80&w=1600&auto=format&fit=crop',
        'https://images.unsplash.com/photo-1501630834273-4b5604d2ee31?q=80&w=1600&auto=format&fit=crop'
      ],
      rain: [
        'https://images.unsplash.com/photo-1472145246862-b24cf25c4a36?q=80&w=1600&auto=format&fit=crop',
        'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=1600&auto=format&fit=crop'
      ],
      snow: [
        'https://images.unsplash.com/photo-1482192596544-9eb780fc7f66?q=80&w=1600&auto=format&fit=crop',
        'https://images.unsplash.com/photo-1482192505345-5655af888cc4?q=80&w=1600&auto=format&fit=crop'
      ],
      default: [
        'https://images.unsplash.com/photo-1501785888041-af3ef285b470?q=80&w=1600&auto=format&fit=crop'
      ]
    };

    let key = 'default';
    if (m.includes('clear')) key = 'clear';
    else if (m.includes('cloud')) key = 'clouds';
    else if (m.includes('rain') || m.includes('drizzle')) key = 'rain';
    else if (m.includes('snow')) key = 'snow';

    const list = fallbacks[key] || fallbacks.default;
    const url = list[Math.floor(Math.random() * list.length)];
    const overlay = 'rgba(0,0,0,0.2)';
    document.body.style.backgroundImage = `linear-gradient(160deg, ${overlay} 0%, ${overlay} 100%), url('${url}')`;
    document.body.style.backgroundSize = 'cover';
    document.body.style.backgroundPosition = 'center';
    document.body.style.backgroundAttachment = 'fixed';
  }

  // ----- City background photo (from Wikimedia Commons via Wikipedia) -----
  /**
   * Attempt to set a city/landmark background image using Wikipedia APIs near the given coordinates.
   * Falls back silently if no image is found.
   * @param {number} lat
   * @param {number} lon
   * @param {string} [cityNameForSearch]
   */
  async function setCityBackground(lat, lon, cityNameForSearch) {
    // clear first to allow fallback if needed
    document.body.style.backgroundImage = '';

    try {
      // Use Wikipedia Geosearch to find nearby pages
      const gsUrl = `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${encodeURIComponent(lat + '|' + lon)}&gsradius=10000&gslimit=10&format=json&origin=*`;
      const res = await fetch(gsUrl);
      if (!res.ok) throw new Error('wiki search failed');
      const data = await res.json();
      const pages = data?.query?.geosearch || [];
      if (!pages.length) { return; }

      // Prefer landmarks, else fallback to first page
      const page = pages.find(p => /museum|tower|park|palace|bridge|cathedral|monument|square|fort|castle|temple|garden|zoo|stadium/i.test(p.title)) || pages[0];

      // Get summary (which often contains a thumbnail)
      const title = encodeURIComponent(page.title);
      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`;
      const sumRes = await fetch(summaryUrl);
      if (!sumRes.ok) { return; }
      const sum = await sumRes.json();

      // Try to find the largest thumbnail (if any)
      // Prefer higher-resolution original image if available
      const bg = sum?.originalimage?.source || sum?.thumbnail?.source;
      if (bg) {
        document.body.style.backgroundImage = `linear-gradient(160deg, rgba(0,0,0,0.2) 0%, rgba(0,0,0,0.2) 100%), url('${bg}')`;
        document.body.style.backgroundSize = 'cover';
        document.body.style.backgroundPosition = 'center';
        document.body.style.backgroundAttachment = 'fixed';
        document.body.style.imageRendering = 'auto';
      }
    } catch (e) {
      console.error(e);
    }
  }

  // ---------------------- Event handlers and UI logic ----------------------

  // Submit button (#submit-btn) submits the search form and fetches weather for the typed city
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = cityInput.value.trim();
    if (!q) {
      setMessage('Please enter a city name.', 'error');
      result.classList.add('hidden');
      return;
    }

    clearMessage();
    toggleLoading(true);

    try {
      const data = await fetchWeatherByQ(q);
      renderCurrent(data);
      renderForecast(data);
      setMessage(`Showing current weather for ${data.current.name}, ${data.current.sys?.country || ''}`.trim());
    } catch (err) {
      console.error(err);
      result.classList.add('hidden');
      forecastSection.classList.add('hidden');
      if (String(err.message || '').includes('404')) {
        setMessage('City not found. Please check the spelling and try again.', 'error');
      } else if (String(err.message || '').includes('401')) {
        setMessage('Invalid API key. Please update your API key in config.js or via ?apiKey=YOUR_KEY.', 'error');
      } else {
        setMessage('Failed to fetch weather. Please try again later.', 'error');
      }
    } finally {
      toggleLoading(false);
    }
  });

  // Geolocation button (#loc-btn): uses browser geolocation to fetch weather for current location
  locBtn?.addEventListener('click', async () => {
    if (!('geolocation' in navigator)) {
      setMessage('Geolocation is not supported by your browser.', 'error');
      return;
    }
    clearMessage();
    toggleLoading(true);
    try {
      const pos = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 })
      );
      const { latitude, longitude } = pos.coords;
      const place = await reverseGeocode(latitude, longitude);
      cityInput.value = [place.name, place.state, place.country].filter(Boolean).join(', ');
      // set background based on precise coords
      setCityBackground(latitude, longitude).catch(() => {});
      const data = await fetchWeatherByCoords(latitude, longitude);
      renderCurrent(data);
      renderForecast(data);
      setMessage(`Showing current weather for ${data.current.name}, ${data.current.sys?.country || ''}`.trim());
    } catch (err) {
      console.error(err);
      result.classList.add('hidden');
      forecastSection.classList.add('hidden');
      setMessage('Unable to get your location or fetch weather. Please try again.', 'error');
    } finally {
      toggleLoading(false);
    }
  });

  // Unit toggle buttons:
  // - #unit-c switches to metric and re-fetches data for the last shown location
  // - #unit-f switches to imperial and re-fetches data for the last shown location
  unitBtnC.addEventListener('click', async () => {
    if (units === 'metric') return;
    setUnits('metric');
    if (currentCoords) {
      toggleLoading(true);
      try {
        const data = await fetchWeatherByCoords(currentCoords.lat, currentCoords.lon);
        renderCurrent(data);
        renderForecast(data);
      } catch (e) { console.error(e); }
      finally { toggleLoading(false); }
    } else if (locationEl.textContent) {
      form.dispatchEvent(new Event('submit'));
    }
  });
  unitBtnF.addEventListener('click', async () => {
    if (units === 'imperial') return;
    setUnits('imperial');
    if (currentCoords) {
      toggleLoading(true);
      try {
        const data = await fetchWeatherByCoords(currentCoords.lat, currentCoords.lon);
        renderCurrent(data);
        renderForecast(data);
      } catch (e) { console.error(e); }
      finally { toggleLoading(false); }
    } else if (locationEl.textContent) {
      form.dispatchEvent(new Event('submit'));
    }
  });

  // On load: restore saved units and optionally auto-run a city from the URL hash (e.g., #London)
  window.addEventListener('load', () => {
    const hashCity = decodeURIComponent((window.location.hash || '').slice(1));
    const savedUnits = localStorage.getItem(UNIT_KEY);
    if (savedUnits) setUnits(savedUnits);
    if (hashCity) {
      cityInput.value = hashCity;
      form.dispatchEvent(new Event('submit'));
    }
  });

  // ----- Autocomplete -----
  let acAbort = null;
  // Typing in #city-input triggers geocoding suggestions, which populate #suggestions
  cityInput.addEventListener('input', async () => {
    const q = cityInput.value.trim();
    if (!q) { hideSuggestions(); return; }
    // debounce-like: cancel previous
    if (acAbort) acAbort.abort();
    acAbort = new AbortController();
    try {
      const items = await geocodeSuggestions(q, acAbort.signal);
      renderSuggestions(items);
    } catch (e) { /* ignore */ }
  });

  // Keyboard navigation within suggestions listbox
  cityInput.addEventListener('keydown', (e) => {
    if (suggestionsEl.classList.contains('hidden')) return;
    const items = Array.from(suggestionsEl.querySelectorAll('.suggestion-item'));
    if (!items.length) return;
    const idx = items.findIndex(el => el.getAttribute('aria-selected') === 'true');
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = items[(idx + 1) % items.length];
      setActiveSuggestion(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = items[(idx - 1 + items.length) % items.length];
      setActiveSuggestion(next);
    } else if (e.key === 'Enter') {
      const active = items[idx >= 0 ? idx : 0];
      if (active) {
        e.preventDefault();
        chooseSuggestion(active);
      }
    } else if (e.key === 'Escape') {
      hideSuggestions();
    }
  });

  // Clicking outside the suggestions closes it
  document.addEventListener('click', (e) => {
    if (!suggestionsEl.contains(e.target) && e.target !== cityInput) {
      hideSuggestions();
    }
  });

  /**
   * Get up to 5 geocode suggestions for the query text.
   * @param {string} q
   * @param {AbortSignal} signal
   * @returns {Promise<Array<{name:string, lat:number, lon:number, country:string, state?:string}>>}
   */
  async function geocodeSuggestions(q, signal) {
    if (!apiKey) return [];
    const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(q)}&limit=5&appid=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = await res.json();
    return (Array.isArray(data) ? data : []).map(item => ({
      name: item.name,
      lat: item.lat,
      lon: item.lon,
      country: item.country,
      state: item.state
    }));
  }

  /**
   * Render autocomplete suggestions into the listbox below the city input.
   * First item is marked aria-selected=true by default.
   */
  function renderSuggestions(items) {
    suggestionsEl.innerHTML = '';
    if (!items.length) { hideSuggestions(); return; }
    cityInput.setAttribute('aria-expanded', 'true');
    suggestionsEl.classList.remove('hidden');
    items.forEach((it, i) => {
      const el = document.createElement('div');
      el.id = `sugg-${i}`;
      el.className = 'suggestion-item';
      el.setAttribute('role', 'option');
      el.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      el.textContent = [it.name, it.state, it.country].filter(Boolean).join(', ');
      el.addEventListener('mouseenter', () => setActiveSuggestion(el));
      el.addEventListener('click', () => chooseSuggestion(el));
      el.dataset.lat = it.lat;
      el.dataset.lon = it.lon;
      suggestionsEl.appendChild(el);
    });
  }

  /** Mark the given suggestion element as the active (aria-selected=true) item. */
  function setActiveSuggestion(el) {
    Array.from(suggestionsEl.children).forEach(child => child.setAttribute('aria-selected', 'false'));
    el.setAttribute('aria-selected', 'true');
  }

  /**
   * Choose a suggestion: fill input, hide list, fetch weather for that location.
   * @param {HTMLElement} el - Suggestion element containing data-lat and data-lon
   */
  async function chooseSuggestion(el) {
    const lat = parseFloat(el.dataset.lat);
    const lon = parseFloat(el.dataset.lon);
    cityInput.value = el.textContent;
    hideSuggestions();
    clearMessage();
    toggleLoading(true);
    try {
      setCityBackground(lat, lon, cityInput.value).catch(() => {});
      const data = await fetchWeatherByCoords(lat, lon);
      renderCurrent(data);
      renderForecast(data);
      setMessage(`Showing current weather for ${data.current.name}, ${data.current.sys?.country || ''}`.trim());
      setCityBackground(lat, lon, cityInput.value).catch(() => {});
    } catch (e) {
      console.error(e);
    } finally {
      toggleLoading(false);
    }
  }

  /** Hide the autocomplete suggestions listbox. */
  function hideSuggestions() {
    suggestionsEl.classList.add('hidden');
    cityInput.setAttribute('aria-expanded', 'false');
  }
})();
