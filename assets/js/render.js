/* 연구 실적 목록 렌더링 — SPEC 5항
 *
 * 무엇: data/publications.json 과 data/awards.json 을 fetch 로 읽어
 *       publications.html 의 4개 섹션(#journal / #conference / #patent / #awards)을 채운다.
 * 왜:   논문·수상은 자주 늘어나는 데이터라 HTML 이 아니라 JSON 으로 분리했다.
 *       폰에서 JSON 에 객체 하나만 추가하면 사이트가 갱신되도록 하는 것이 목적이다 (SPEC 8항).
 *
 * 규칙
 *  - 라이브러리 없이 순수 DOM API 만 사용한다.
 *  - 로드/문법 오류는 빈 화면이 아니라 화면에 원인을 표시한다 (폰에서 원인 파악이 가능해야 함).
 *  - 항목이 0건인 섹션은 hidden 을 유지해 통째로 숨긴다 (SPEC 4.2).
 */

(function () {
  var statusBox = document.getElementById('data-status');

  /* 미출판 항목 정렬에서 본인의 저자 순위를 찾을 때 쓴다.
     저자 목록에 적히는 영문 표기와 똑같이 적어야 한다. */
  var SELF_NAME = 'Yunseon Byun';

  function showError(message) {
    if (!statusBox) return;
    statusBox.className = 'data-error';
    // file:// 로 열면 fetch 가 막힌다. 원인을 헷갈리지 않도록 안내를 덧붙인다.
    statusBox.textContent = 'Failed to load data: ' + message +
      (location.protocol === 'file:'
        ? ' (Opened as a local file. Data loads only over http(s) — check the published site.)'
        : '');
  }

  // JSON 을 읽는다. 문법 오류와 404 를 구분해서 알려준다.
  function loadJson(name) {
    var url = 'data/' + name;
    // cache: 'no-cache' — 캐시는 쓰되 매번 서버에 변경 여부를 확인한다.
    // GitHub Pages 가 JSON 에 10분짜리 캐시 헤더를 붙여, 이것이 없으면 폰에서 데이터를
    // 고쳐 커밋해도 최대 10분간 예전 목록이 보인다. 파일이 그대로면 서버가 304 만 돌려준다.
    return fetch(url, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error(url + ' (HTTP ' + res.status + ')');
      return res.text();
    }).then(function (text) {
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        // 폰에서 쉼표를 빠뜨렸을 때 어느 파일인지 알아야 한다.
        throw new Error(url + ' — JSON syntax error: ' + e.message);
      }
      if (!Array.isArray(parsed)) {
        throw new Error(url + ' — the top level must be an array [ ]');
      }
      return parsed;
    });
  }

  function field(item, name) {
    // 선택 필드가 비었거나 키가 없어도 렌더링이 멈추지 않도록 한다.
    var v = item[name + '_en'];
    return (v === undefined || v === null) ? '' : String(v);
  }

  function appendLine(parent, cls, text) {
    if (!text) return;
    var el = document.createElement('span');
    el.className = cls;
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  // 제목 한 줄. link 가 있으면 제목 자체를 링크로 만든다.
  function appendTitle(box, title, link) {
    if (link) {
      var a = document.createElement('a');
      a.className = 'pub-title';
      a.href = link;
      a.textContent = title + ' ↗';
      box.appendChild(a);
    } else {
      appendLine(box, 'pub-title', title);
    }
  }

  // 논문 / 학회 발표 / 특허 항목 한 건
  function publicationNode(item) {
    var box = document.createElement('div');
    box.className = 'pub-item' + (item.highlight === true ? ' is-highlight' : '');

    appendTitle(box, field(item, 'title'), item.link ? String(item.link) : '');
    appendLine(box, 'pub-authors', field(item, 'authors'));
    var venueEl = appendLine(box, 'pub-venue', field(item, 'venue'));

    /* JCR 분위는 게재지 줄 끝에 배지로 붙인다 (journal 항목에만 값이 있다).
       값이 비어 있으면 아무것도 그리지 않는다.
       게재지가 없는 항목이면 배지만 따로 한 줄로 둔다. */
    if (item.jcr) {
      var badge = document.createElement('span');
      badge.className = 'pub-jcr';
      badge.textContent = String(item.jcr);
      (venueEl || box).appendChild(badge);
    }
    return box;
  }

  // 수상 항목 한 건. 저자·게재지가 없고 수여기관과 수상일이 있다 (SPEC 3.2).
  function awardNode(item) {
    var box = document.createElement('div');
    box.className = 'pub-item';

    appendTitle(box, field(item, 'title'), item.link ? String(item.link) : '');
    appendLine(box, 'pub-authors', field(item, 'org'));
    /* 화면에는 연-월까지만 찍는다.
       date 는 정렬을 위해 YYYY-MM-DD 로 저장하지만, 일자를 모르면 01 로 채우도록
       되어 있어(SPEC 3.2) 그대로 보여주면 실제 날짜가 아닌 값이 날짜처럼 읽힌다. */
    appendLine(box, 'pub-venue', item.date ? String(item.date).substring(0, 7) : '');
    return box;
  }

  /* 섹션 하나를 그린다 (SPEC 4.2). 항목이 없으면 섹션을 숨긴 채로 둔다.
     groupByYear 가 false 면 연도 묶음 없이 목록만 그린다.
     미출판 항목은 연도가 없어 묶을 기준이 없기 때문이다. */
  function renderSection(id, rows, makeNode, groupByYear) {
    var section = document.getElementById(id);
    if (!section) return 0;
    if (rows.length === 0) return 0;

    /* 한 연도를 .pub-group 하나로 묶는다.
       왼쪽 거터에 연도, 오른쪽에 그 해의 항목들이 들어간다 (style.css 의 .pub-group 그리드). */
    var list = section.querySelector('.pub-list');
    var currentYear = null;
    var items = null;

    if (!groupByYear) {
      // 연도 거터는 비운 채로 유지한다. 그래야 다른 섹션과 항목의 왼쪽 선이 맞는다.
      var flatGroup = document.createElement('div');
      flatGroup.className = 'pub-group';
      flatGroup.appendChild(document.createElement('span'));

      var flat = document.createElement('div');
      flat.className = 'pub-items';
      for (var f = 0; f < rows.length; f++) flat.appendChild(makeNode(rows[f]));

      flatGroup.appendChild(flat);
      list.appendChild(flatGroup);
      section.hidden = false;
      return rows.length;
    }

    for (var i = 0; i < rows.length; i++) {
      if (rows[i].__year !== currentYear) {
        currentYear = rows[i].__year;

        var group = document.createElement('div');
        group.className = 'pub-group';

        var head = document.createElement('h3');
        head.className = 'pub-year';
        // 연도를 모르는 항목(심사 중인 특허 등)은 거터를 비운다. 0 을 찍지 않기 위함이다.
        head.textContent = currentYear > 0 ? currentYear : '';
        group.appendChild(head);

        items = document.createElement('div');
        items.className = 'pub-items';
        group.appendChild(items);

        list.appendChild(group);
      }
      items.appendChild(makeNode(rows[i]));
    }

    section.hidden = false;
    return rows.length;
  }

  /* 정렬 (SPEC 3.1)
     year 내림차순, 같은 해 안에서는 배열 역순 — 뒤에 있는 항목이 위로 온다.
     폰에서 파일 끝에 객체를 덧붙이면 그 해의 맨 위에 표시되게 하기 위함이다.

     연도가 비어 있는 항목(심사 중인 특허 등)은 아직 확정되지 않은 것이므로
     맨 아래가 아니라 맨 위에 둔다. */
  function yearRank(row) {
    return row.__year > 0 ? row.__year : Infinity;
  }

  function sortPublications(rows) {
    return rows.sort(function (a, b) {
      if (yearRank(b) !== yearRank(a)) return yearRank(b) - yearRank(a);
      return b.__index - a.__index;
    });
  }

  /* 미출판 항목의 진행 단계. venue_en 의 상태 표기로 판단한다.
     상태를 적지 않은 항목은 맨 뒤로 보낸다. */
  function workingStage(item) {
    var venue = String(item.venue_en || '').toLowerCase();
    if (venue.indexOf('accepted') >= 0) return 0;
    if (venue.indexOf('under review') >= 0) return 1;
    if (venue.indexOf('in preparation') >= 0) return 2;
    return 3;
  }

  /* 저자 목록에서 본인의 순위. 작을수록 앞에 온다.
     제1저자이거나 교신저자(*)면 0, 그 밖에는 공저자 순서(2저자면 1, 3저자면 2 …).
     이름을 찾지 못하면 맨 뒤로 보낸다. */
  function authorRank(item) {
    var names = String(item.authors_en || '').split(',');
    for (var n = 0; n < names.length; n++) {
      if (names[n].indexOf(SELF_NAME) < 0) continue;
      if (n === 0) return 0;
      if (names[n].indexOf('*') >= 0) return 0;
      return n;
    }
    return 99;
  }

  function pick(all, type) {
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (all[i].type === type) out.push(all[i]);
    }
    return sortPublications(out);
  }

  Promise.all([loadJson('publications.json'), loadJson('awards.json')])
    .then(function (result) {
      var pubs = result[0];
      var awards = result[1];

      // 정렬 기준값을 미리 붙여 둔다. 원본 배열 순서(__index)가 같은 해 안의 순서를 결정한다.
      for (var i = 0; i < pubs.length; i++) {
        pubs[i].__index = i;
        pubs[i].__year = Number(pubs[i].year) || 0;
      }
      // 수상은 date 내림차순 (SPEC 3.2). 연도 묶음은 date 앞 4자리를 쓴다.
      for (var j = 0; j < awards.length; j++) {
        awards[j].__year = Number(String(awards[j].date || '').substring(0, 4)) || 0;
      }
      awards.sort(function (a, b) {
        return String(b.date || '').localeCompare(String(a.date || ''));
      });

      /* 미출판 항목은 연도가 없으므로 다음 순서로 정렬한다.
         ① 진행 단계: accepted → under review → in preparation
         ② 같은 단계 안에서는 본인의 저자 순위: 제1저자·교신저자가 먼저,
            그 다음은 공저자 순서
         ③ 그래도 같으면 배열 역순 (뒤에 붙인 것이 위로) */
      var workingRows = [];
      for (var w = 0; w < pubs.length; w++) {
        if (pubs[w].type === 'working') workingRows.push(pubs[w]);
      }
      workingRows.sort(function (a, b) {
        if (workingStage(a) !== workingStage(b)) return workingStage(a) - workingStage(b);
        if (authorRank(a) !== authorRank(b)) return authorRank(a) - authorRank(b);
        return b.__index - a.__index;
      });

      var count = 0;
      count += renderSection('journal',    pick(pubs, 'journal'),    publicationNode, true);
      count += renderSection('working',    workingRows,              publicationNode, false);
      count += renderSection('conference', pick(pubs, 'conference'), publicationNode, true);
      count += renderSection('patent',     pick(pubs, 'patent'),     publicationNode, true);
      count += renderSection('awards',     awards,                   awardNode,       true);

      // 저자 표기 범례는 논문/발표/특허가 한 건이라도 있을 때만 보인다.
      var note = document.getElementById('author-note');
      if (note && pubs.length > 0) note.hidden = false;

      if (statusBox) {
        if (count === 0) {
          statusBox.textContent = 'No entries yet.';
        } else {
          statusBox.remove();
        }
      }
    })
    .catch(function (err) {
      showError(err.message);
    });
})();
