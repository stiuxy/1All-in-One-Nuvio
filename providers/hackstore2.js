// Hackstore2 — Nuvio plugin (from HnDK0/external-sources hackstore2.lua)
// Site: https://hackstore2.com  — API JSON + embeds vimeos.net / videoapp.zip
// v1.0.0

var SITE = 'https://hackstore2.com';
var API = SITE + '/api/rest';
var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function _get(url, headers) {
  var h = {
    'User-Agent': UA,
    'Accept': 'application/json,text/html,*/*',
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
  };
  if (headers) {
    for (var k in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, k)) h[k] = headers[k];
    }
  }
  return fetch(url, { headers: h })
    .then(function (r) { return r.body || ''; })
    .catch(function () { return ''; });
}

function _postForm(url, body, headers) {
  var h = {
    'User-Agent': UA,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Accept': '*/*'
  };
  if (headers) {
    for (var k in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, k)) h[k] = headers[k];
    }
  }
  return fetch(url, { method: 'POST', headers: h, body: body })
    .then(function (r) { return r.body || ''; })
    .catch(function () { return ''; });
}

function _api(path) {
  return _get(API + path, {
    'Accept': 'application/json',
    'X-Requested-With': 'XMLHttpRequest'
  }).then(function (body) {
    if (!body) return null;
    try {
      var data = JSON.parse(body);
      if (!data || data.error) return null;
      return data.data;
    } catch (e) {
      return null;
    }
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

// TMDB title via public HTML (sin API key)
function _tmdbMeta(tmdbId, mediaType) {
  var path = mediaType === 'tv' || mediaType === 'series' ? 'tv' : 'movie';
  var url = 'https://www.themoviedb.org/' + path + '/' + tmdbId + '?language=es-ES';
  return _get(url, { Accept: 'text/html' }).then(function (html) {
    if (!html) {
      return _get('https://www.themoviedb.org/' + path + '/' + tmdbId).then(function (html2) {
        return _parseTmdbHtml(html2 || '');
      });
    }
    return _parseTmdbHtml(html);
  });
}

function _parseTmdbHtml(html) {
  var title =
    _clean((html.match(/property="og:title"\s+content="([^"]+)"/i) || [])[1]) ||
    _clean((html.match(/<title>([^<]+)<\/title>/i) || [])[1]);
  title = title
    .replace(/\s*[—\-]\s*The\s*Movie\s*Database\s*\(TMDB\)\s*$/i, '')
    .replace(/\s*\(\d{4}\)\s*$/, function (m) { return m; });
  var year = _year(
    (html.match(/property="og:title"\s+content="[^"]*\((\d{4})\)/i) || [])[1] ||
    (html.match(/class="tag release_date"[^>]*>\s*\(?(\d{4})/i) || [])[1] ||
    title
  );
  var pure = title.replace(/\s*\(\d{4}\)\s*$/, '').replace(/^\s+|\s+$/g, '');
  return { title: pure || title, year: year, original: pure };
}

function _searchSite(query, postType) {
  var q = _enc(query);
  return _api('/search?post_type=' + postType + '&query=' + q).then(function (data) {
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
      var a = nt.split(' ');
      var hits = 0;
      for (var j = 0; j < a.length; j++) {
        if (a[j].length > 2 && (pt.indexOf(a[j]) >= 0 || ot.indexOf(a[j]) >= 0)) hits++;
      }
      score += hits * 8;
    }
    var py = _year(p.release_date || p.title || '');
    if (year && py && year === py) score += 40;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore >= 20 ? best : posts[0];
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

// vimeos.net PoW form → master.m3u8 + X-XVS-Playback
function _vimeosStream(embedUrl, label) {
  return _get(embedUrl, { Referer: SITE + '/' }).then(function (page) {
    if (!page) return null;

    // videoapp.zip wraps vimeos iframe
    if (/videoapp/i.test(embedUrl)) {
      var iframe = (page.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/i) || [])[1];
      if (!iframe) return null;
      embedUrl = iframe;
      return _get(embedUrl, { Referer: SITE + '/' }).then(function (page2) {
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
  var re = /<input[^>]*name="([^"]+)"[^>]*>/gi;
  var m;
  while ((m = re.exec(page)) !== null) {
    var name = m[1];
    var tag = m[0];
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
  var label = _clean((lang ? lang + ' ' : '') + quality) || 'Stream';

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

  // otros embeds: intentar m3u8/mp4 en la página
  return _get(url, { Referer: SITE + '/' }).then(function (html) {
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
        Referer: (url.match(/^(https?:\/\/[^/]+)/) || [])[1] + '/',
        'User-Agent': UA
      }
    };
  }).catch(function () { return null; });
}

function _streamsFromPostId(postId, titleHint) {
  return _players(postId).then(function (list) {
    if (!list.length) return [];
    var jobs = [];
    for (var i = 0; i < list.length; i++) {
      jobs.push(_resolveEntry(list[i]));
    }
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

function getStreams(tmdbId, mediaType, season, episode) {
  var isTv = mediaType === 'tv' || mediaType === 'series';
  var postType = isTv ? 'tvshows' : 'movies';

  return _tmdbMeta(tmdbId, mediaType).then(function (meta) {
    var title = (meta && meta.title) || '';
    var year = (meta && meta.year) || '';
    if (!title) return [];

    // también probar original_title vía segunda búsqueda si hace falta
    return _searchSite(title, postType).then(function (posts) {
      var pick = _pickBest(posts, title, year);
      if (!pick && year) {
        return _searchSite(title.replace(/\s*\(\d{4}\)\s*$/, ''), postType).then(function (posts2) {
          return { pick: _pickBest(posts2, title, year), title: title, year: year };
        });
      }
      return { pick: pick, title: title, year: year };
    }).then(function (ctx) {
      var pick = ctx.pick;
      if (!pick || !pick._id) return [];

      if (!isTv) {
        return _streamsFromPostId(pick._id, ctx.title + (ctx.year ? ' (' + ctx.year + ')' : ''));
      }

      // Series: listar episodios y localizar SxE
      return _episodes(pick._id).then(function (eps) {
        var sNum = parseInt(season, 10) || 1;
        var eNum = parseInt(episode, 10) || 1;
        var found = null;
        for (var i = 0; i < eps.length; i++) {
          var e = eps[i];
          var sn = parseInt(e.season_number, 10) || 1;
          var en = parseInt(e.episode_number, 10) || 0;
          if (sn === sNum && en === eNum) {
            found = e;
            break;
          }
        }
        if (!found || !found._id) return [];
        var hint = ctx.title + ' S' + sNum + 'E' + eNum;
        return _streamsFromPostId(found._id, hint);
      });
    });
  }).catch(function () {
    return [];
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getStreams: getStreams };
} else {
  global.getStreams = getStreams;
}
