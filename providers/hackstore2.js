// Hackstore2 — Nuvio plugin (HnDK0/external-sources → Nuvio)
// https://hackstore2.com  | API JSON + vimeos.net / videoapp.zip
// v1.0.1 — fetch compatible Nuvio (text/json) + matching series más robusto

var SITE = 'https://hackstore2.com';
var API = SITE + '/api/rest';
var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function _headers(extra) {
  var h = {
    'User-Agent': UA,
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
  };
  if (extra) {
    for (var k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
    }
  }
  return h;
}

function _getText(url, extraHeaders) {
  return fetch(url, { headers: _headers(extraHeaders) })
    .then(function (r) {
      if (!r) return '';
      if (typeof r.text === 'function') return r.text();
      if (typeof r.body === 'string') return r.body;
      return '';
    })
    .catch(function () { return ''; });
}

function _getJson(url, extraHeaders) {
  var h = _headers(extraHeaders);
  if (!h.Accept) h.Accept = 'application/json';
  return fetch(url, { headers: h })
    .then(function (r) {
      if (!r) return null;
      if (typeof r.json === 'function') {
        return r.json().catch(function () { return null; });
      }
      if (typeof r.text === 'function') {
        return r.text().then(function (t) {
          try { return JSON.parse(t); } catch (e) { return null; }
        });
      }
      if (typeof r.body === 'string') {
        try { return JSON.parse(r.body); } catch (e) { return null; }
      }
      return null;
    })
    .catch(function () { return null; });
}

function _postForm(url, body, extraHeaders) {
  var h = _headers(extraHeaders);
  h['Content-Type'] = 'application/x-www-form-urlencoded';
  return fetch(url, { method: 'POST', headers: h, body: body })
    .then(function (r) {
      if (!r) return '';
      if (typeof r.text === 'function') return r.text();
      if (typeof r.body === 'string') return r.body;
      return '';
    })
    .catch(function () { return ''; });
}

function _api(path) {
  return _getJson(API + path, {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest'
  }).then(function (data) {
    if (!data || data.error) return null;
    return data.data;
  });
}

function _clean(s) {
  return String(s || '').replace(/^\s+|\s+$/g, '');
}

function _enc(s) {
  return encodeURIComponent(String(s || ''));
}

function _year(s) {
  var m = String(s || '').match(/(19|20)\d{2}/);
  return m ? m[0] : '';
}

function _norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[áàäâ]/g, 'a')
    .replace(/[éèëê]/g, 'e')
    .replace(/[íìïî]/g, 'i')
    .replace(/[óòöô]/g, 'o')
    .replace(/[úùüû]/g, 'u')
    .replace(/ñ/g, 'n')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^\s+|\s+$/g, '');
}

function _isTv(mediaType) {
  var t = String(mediaType || '').toLowerCase();
  return t === 'tv' || t === 'series' || t === 'show';
}

function _tmdbMeta(tmdbId, mediaType) {
  var path = _isTv(mediaType) ? 'tv' : 'movie';
  var url = 'https://www.themoviedb.org/' + path + '/' + tmdbId + '?language=es-ES';
  return _getText(url, { Accept: 'text/html' }).then(function (html) {
    if (!html || html.length < 200) {
      return _getText('https://www.themoviedb.org/' + path + '/' + tmdbId, { Accept: 'text/html' })
        .then(_parseTmdbHtml);
    }
    return _parseTmdbHtml(html);
  });
}

function _parseTmdbHtml(html) {
  html = html || '';
  var title =
    _clean((html.match(/property="og:title"\s+content="([^"]+)"/i) || [])[1]) ||
    _clean((html.match(/<title>([^<]+)<\/title>/i) || [])[1]);
  title = title
    .replace(/\s*[—\-–]\s*The\s*Movie\s*Database\s*\(TMDB\)\s*$/i, '')
    .replace(/\s*\|\s*TMDB\s*$/i, '');
  var year = _year(
    (html.match(/property="og:title"\s+content="[^"]*\((\d{4})\)/i) || [])[1] ||
    (html.match(/class="tag[^"]*release_date[^"]*"[^>]*>[\s\S]*?(\d{4})/i) || [])[1] ||
    title
  );
  var pure = title.replace(/\s*\(\d{4}\)\s*$/, '').replace(/^\s+|\s+$/g, '');
  var original =
    _clean((html.match(/original_title["']?\s*[:=]\s*["']([^"']+)/i) || [])[1]) || pure;
  return { title: pure || title, year: year, original: original || pure };
}

function _searchSite(query, postType) {
  return _api('/search?post_type=' + postType + '&query=' + _enc(query)).then(function (data) {
    return (data && data.posts) || [];
  });
}

function _pickBest(posts, title, year) {
  if (!posts || !posts.length) return null;
  var nt = _norm(title);
  var best = null;
  var bestScore = -1;
  for (var i = 0; i < posts.length; i++) {
    var p = posts[i];
    var pt = _norm(p.title || '');
    var ot = _norm(p.original_title || '');
    var score = 0;
    if (pt === nt || ot === nt) score += 100;
    else if (pt.indexOf(nt) >= 0 || nt.indexOf(pt) >= 0) score += 60;
    else if (ot.indexOf(nt) >= 0 || nt.indexOf(ot) >= 0) score += 50;
    else {
      var parts = nt.split(' ');
      var hits = 0;
      for (var j = 0; j < parts.length; j++) {
        if (parts[j].length > 2 && (pt.indexOf(parts[j]) >= 0 || ot.indexOf(parts[j]) >= 0)) hits++;
      }
      score += hits * 10;
    }
    var py = _year(p.release_date || p.title || '');
    if (year && py && year === py) score += 40;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore >= 15 ? best : posts[0];
}

function _players(postId) {
  return _api('/player?post_id=' + String(postId)).then(function (data) {
    return Array.isArray(data) ? data : [];
  });
}

function _episodes(seriesId) {
  return _api('/episodes?post_id=' + String(seriesId)).then(function (data) {
    return Array.isArray(data) ? data : [];
  });
}

function _vimeosStream(embedUrl, label) {
  return _getText(embedUrl, { Referer: SITE + '/', Accept: 'text/html' }).then(function (page) {
    if (!page) return null;

    if (/videoapp/i.test(embedUrl)) {
      var iframe = (page.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/i) || [])[1];
      if (!iframe) return null;
      embedUrl = iframe;
      return _getText(embedUrl, { Referer: SITE + '/', Accept: 'text/html' }).then(function (page2) {
        return _vimeosFromPage(page2 || '', embedUrl, label);
      });
    }
    return _vimeosFromPage(page, embedUrl, label);
  }).catch(function () { return null; });
}

function _vimeosFromPage(page, embedUrl, label) {
  var action = (page.match(/<form[^>]+id="playback"[^>]+action="([^"]+)"/i) || [])[1];
  if (!action) return null;
  if (action.charAt(0) === '/') {
    var origin = (embedUrl.match(/^(https?:\/\/[^/]+)/) || [])[1] || 'https://vimeos.net';
    action = origin + action;
  }

  var fields = [];
  var credential = null;
  var re = /<input([^>]*)>/gi;
  var m;
  while ((m = re.exec(page)) !== null) {
    var tag = m[1];
    var name = (tag.match(/name="([^"]+)"/i) || [])[1];
    if (!name) continue;
    var value = (tag.match(/value="([^"]*)"/i) || [])[1] || '';
    fields.push(_enc(name) + '=' + _enc(value));
    if (name === 'pg_credential') credential = value;
  }
  if (!fields.length) return null;

  return _postForm(action, fields.join('&'), {
    Origin: 'https://vimeos.net',
    Referer: embedUrl,
    'Upgrade-Insecure-Requests': '1'
  }).then(function (body) {
    if (!body) return null;
    var stream = (body.match(/(https:\/\/[^"'\s]+\.m3u8[^"'\s]*)/) || [])[1];
    if (!stream) return null;
    return {
      name: 'Hackstore2 · ' + (label || 'Vimeos'),
      title: label || 'Vimeos',
      url: stream,
      quality: label || 'auto',
      headers: {
        Referer: 'https://vimeos.net/',
        'X-XVS-Playback': credential || '',
        Connection: 'close',
        'User-Agent': UA
      }
    };
  });
}

function _resolveEntry(entry) {
  var url = entry && entry.url;
  if (!url || typeof url !== 'string') return Promise.resolve(null);

  var lang = _clean(entry.lang || '');
  var quality = _clean(entry.quality || '');
  var label = _clean((lang ? lang + ' · ' : '') + quality) || 'Stream';

  if (/vimeos|videoapp/i.test(url)) {
    return _vimeosStream(url, label);
  }

  if (/\.m3u8|\.mp4/i.test(url)) {
    return Promise.resolve({
      name: 'Hackstore2 · ' + label,
      title: label,
      url: url,
      quality: quality || 'auto',
      headers: { Referer: SITE + '/', 'User-Agent': UA }
    });
  }

  return _getText(url, { Referer: SITE + '/', Accept: 'text/html' }).then(function (html) {
    if (!html) return null;
    var stream =
      (html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i) || [])[1] ||
      (html.match(/(https?:\/\/[^"'\s]+\.mp4[^"'\s]*)/i) || [])[1];
    if (!stream) return null;
    var host = (url.match(/^https?:\/\/([^/]+)/) || [])[1] || 'embed';
    return {
      name: 'Hackstore2 · ' + host + (quality ? ' · ' + quality : ''),
      title: label,
      url: stream,
      quality: quality || 'auto',
      headers: {
        Referer: ((url.match(/^(https?:\/\/[^/]+)/) || [])[1] || SITE) + '/',
        'User-Agent': UA
      }
    };
  }).catch(function () { return null; });
}

function _streamsFromPostId(postId, titleHint) {
  return _players(postId).then(function (list) {
    if (!list.length) return [];
    var jobs = list.map(function (e) { return _resolveEntry(e); });
    return Promise.all(jobs).then(function (arr) {
      var out = [];
      var seen = {};
      for (var j = 0; j < arr.length; j++) {
        var s = arr[j];
        if (!s || !s.url || seen[s.url]) continue;
        seen[s.url] = 1;
        if (titleHint) s.title = titleHint;
        out.push(s);
      }
      return out;
    });
  });
}

function _findEpisode(eps, season, episode) {
  var sNum = parseInt(season, 10) || 1;
  var eNum = parseInt(episode, 10) || 1;
  for (var i = 0; i < eps.length; i++) {
    var e = eps[i];
    var sn = parseInt(e.season_number, 10);
    var en = parseInt(e.episode_number, 10);
    if (sn === sNum && en === eNum) return e;
  }
  var re = new RegExp('temporada[-_ ]?' + sNum + '[-_ ].*episodio[-_ ]?' + eNum + '\\b', 'i');
  for (var k = 0; k < eps.length; k++) {
    if (re.test(String(eps[k].slug || '') + ' ' + String(eps[k].title || ''))) return eps[k];
  }
  return null;
}

function getStreams(tmdbId, mediaType, season, episode) {
  var isTv = _isTv(mediaType);
  var postType = isTv ? 'tvshows' : 'movies';

  return _tmdbMeta(tmdbId, mediaType).then(function (meta) {
    var title = (meta && meta.title) || '';
    var year = (meta && meta.year) || '';
    var original = (meta && meta.original) || title;
    if (!title) return [];

    return _searchSite(title, postType).then(function (posts) {
      var pick = _pickBest(posts, title, year);
      if (pick) return pick;
      if (original && _norm(original) !== _norm(title)) {
        return _searchSite(original, postType).then(function (posts2) {
          return _pickBest(posts2, original, year) || _pickBest(posts2, title, year);
        });
      }
      return null;
    }).then(function (pick) {
      if (!pick || !pick._id) return [];

      if (!isTv) {
        var movieHint = title + (year ? ' (' + year + ')' : '');
        return _streamsFromPostId(pick._id, movieHint);
      }

      return _episodes(pick._id).then(function (eps) {
        var found = _findEpisode(eps, season, episode);
        if (!found || !found._id) return [];
        var sNum = parseInt(season, 10) || 1;
        var eNum = parseInt(episode, 10) || 1;
        var hint = title + ' S' + sNum + 'E' + eNum;
        return _streamsFromPostId(found._id, hint);
      });
    });
  }).catch(function () {
    return [];
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getStreams: getStreams };
} else if (typeof globalThis !== 'undefined') {
  globalThis.getStreams = getStreams;
} else if (typeof global !== 'undefined') {
  global.getStreams = getStreams;
}
