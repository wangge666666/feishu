// === DOM refs ===
var $ = function(id) { return document.getElementById(id); };
var urlInput = $('video-url');
var fetchBtn = $('fetch-btn');
var statusBar = $('status-bar');
var resultCard = $('result-card');
var writeBtn = $('write-btn');
var clearBtn = $('clear-btn');
var writeHint = $('write-hint');

// === API base URL (auto-detect) ===
var API_BASE = (function() {
  return window.location.origin;
})();

// === Current video data ===
var currentData = null;
var isFetching = false;

// === Extract douyin URL from pasted text (handles share text with prefix/suffix) ===
function extractDouyinUrl(text) {
  // Try full video URL first
  var match = text.match(/https?:\/\/www\.douyin\.com\/video\/\d+/);
  if (match) return match[0];

  // Try short link
  match = text.match(/https?:\/\/v\.douyin\.com\/[a-zA-Z0-9_-]+\/?/);
  if (match) return match[0];

  // Try iesdouyin
  match = text.match(/https?:\/\/.*?iesdouyin\.com\/share\/video\/\d+/);
  if (match) return match[0];

  return null;
}

// === Platform detection & URL parsing ===
function parseUrl(url) {
  url = (url || '').trim();
  if (!url) return null;

  // First, try to extract douyin URL from the text (handles share text)
  var douyinUrl = extractDouyinUrl(url);

  // Bilibili: BV号 or AV号
  var bvMatch = url.match(/BV[a-zA-Z0-9]{10}/);
  var avMatch = url.match(/av(\d+)/i);
  if (bvMatch || avMatch) {
    return {
      platform: 'bilibili',
      id: bvMatch ? bvMatch[0] : 'av' + avMatch[1],
      label: 'B站'
    };
  }

  // Douyin: check if we found a douyin URL in the text
  if (douyinUrl) {
    return {
      platform: 'douyin',
      fullUrl: douyinUrl, // Use the clean extracted URL
      label: '抖音'
    };
  }

  // YouTube
  var ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (ytMatch) {
    return {
      platform: 'youtube',
      id: ytMatch[1],
      label: 'YouTube'
    };
  }

  return null;
}

// === Show status ===
function showStatus(msg, type) {
  statusBar.style.display = 'block';
  statusBar.textContent = msg;
  statusBar.className = 'status-bar ' + type;
}

function hideStatus() {
  statusBar.style.display = 'none';
}

// === Show Toast ===
function showToast(msg, type) {
  var toast = document.createElement('div');
  toast.className = 'toast ' + type;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(function() {
    toast.remove();
  }, 2500);
}

// === Format number ===
function formatNum(n) {
  if (n === null || n === undefined) return '—';
  n = Number(n);
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1) + '万';
  return n.toLocaleString();
}

// === Format timestamp ===
function formatDate(ts) {
  if (!ts) return '—';
  var d = new Date(ts * 1000);
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

// === Escape HTML ===
function escapeHtml(str) {
  if (!str) return '';
  var div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

// === ====================== BILIBILI FETCH (frontend direct) ====================== ===
async function fetchBilibili(bvid) {
  var apiUrl = 'https://api.bilibili.com/x/web-interface/view?bvid=' + bvid;
  var resp = await fetch(apiUrl);
  var json = await resp.json();

  if (json.code !== 0) {
    throw new Error('B站API返回错误: ' + (json.message || '未知错误'));
  }

  var d = json.data;
  return {
    platform: 'bilibili',
    platformLabel: 'B站',
    videoUrl: 'https://www.bilibili.com/video/' + bvid,
    ownerName: d.owner ? d.owner.name : '未知',
    title: d.title || '',
    desc: d.desc || '',
    coverUrl: d.pic || '',
    pubdate: d.pubdate || 0,
    pubdateStr: formatDate(d.pubdate),
    stat: {
      view:     d.stat ? d.stat.view : 0,
      danmaku:  d.stat ? d.stat.danmaku : 0,
      like:     d.stat ? d.stat.like : 0,
      coin:     d.stat ? d.stat.coin : 0,
      favorite: d.stat ? d.stat.favorite : 0,
      share:    d.stat ? d.stat.share : 0,
      reply:    d.stat ? d.stat.reply : 0
    }
  };
}

// === ====================== DOUYIN FETCH (via backend API) ====================== ===
async function fetchDouyin(fullUrl) {
  var apiUrl = API_BASE + '/api/fetch?url=' + encodeURIComponent(fullUrl);

  var resp = await fetch(apiUrl);
  var json = await resp.json();

  if (!json.success) {
    throw new Error(json.error || '抖音抓取失败');
  }

  var d = json.data;

  // Ensure stat fields exist
  d.stat = d.stat || {};
  d.stat.danmaku = 0;  // Douyin does not have danmaku
  d.stat.coin = 0;     // Douyin does not have coins

  return d;
}

// === ====================== YOUTUBE FETCH ====================== ===
async function fetchYoutube(videoId) {
  throw new Error(
    'YouTube 抓取需要配置 API Key。请在代码中设置 YOUTUBE_API_KEY 后重试。'
  );
}

// === ====================== MAIN FETCH ====================== ===
async function handleFetch() {
  if (isFetching) return;

  var url = urlInput.value;
  if (!url.trim()) {
    showToast('请先粘贴视频链接', 'error');
    return;
  }

  var parsed = parseUrl(url);
  if (!parsed) {
    showToast('无法识别该链接，请检查链接格式。支持：B站、抖音、YouTube', 'error');
    return;
  }

  isFetching = true;
  fetchBtn.disabled = true;
  fetchBtn.textContent = '⏳ 抓取中...';
  resultCard.style.display = 'none';
  writeHint.style.display = 'none';
  showStatus('正在从 ' + parsed.label + ' 抓取视频数据...', 'loading');

  try {
    var data = null;
    switch (parsed.platform) {
      case 'bilibili':
        data = await fetchBilibili(parsed.id);
        break;
      case 'douyin':
        // Use the clean extracted douyin URL
        data = await fetchDouyin(parsed.fullUrl);
        break;
      case 'youtube':
        data = await fetchYoutube(parsed.id);
        break;
      default:
        throw new Error('不支持的平台');
    }

    currentData = data;
    renderResult(data);
    hideStatus();
    showToast('✅ 数据抓取成功', 'success');
  } catch (err) {
    console.error('[Fetch] Error:', err);
    hideStatus();
    showStatus(err.message, 'error');
    currentData = null;
  } finally {
    isFetching = false;
    fetchBtn.disabled = false;
    fetchBtn.textContent = '🔍 抓取数据';
  }
}

// === ====================== RENDER RESULT ====================== ===
function renderResult(data) {
  $('video-cover').src = data.coverUrl || '';

  $('video-title').textContent = data.title;

  var badge = $('video-platform');
  badge.textContent = data.platformLabel;
  badge.className = 'platform-badge ' + data.platform;

  $('video-owner').textContent = '👤 ' + (data.ownerName || '未知博主');

  $('video-date').textContent = data.pubdateStr ? '📅 ' + data.pubdateStr : '';

  $('video-desc').textContent = data.desc || '暂无简介';

  var stat = data.stat;
  var statItems = [];

  if (data.platform === 'bilibili') {
    statItems = [
      { key: '播放量', value: formatNum(stat.view) },
      { key: '弹幕量', value: formatNum(stat.danmaku) },
      { key: '点赞量', value: formatNum(stat.like) },
      { key: '投币量', value: formatNum(stat.coin) },
      { key: '收藏量', value: formatNum(stat.favorite) },
      { key: '转发量', value: formatNum(stat.share) },
      { key: '评论数', value: formatNum(stat.reply) },
      { key: '视频链接', value: '🔗 ' + (data.videoUrl || ''), raw: true }
    ];
  } else {
    // Douyin / YouTube
    statItems = [
      { key: '播放量', value: formatNum(stat.view) },
      { key: '点赞量', value: formatNum(stat.like) },
      { key: '评论数', value: formatNum(stat.comment || stat.reply) },
      { key: '收藏量', value: formatNum(stat.favorite) },
      { key: '转发量', value: formatNum(stat.share) },
      { key: '视频链接', value: '🔗 ' + (data.videoUrl || ''), raw: true }
    ];
  }

  var html = '';
  statItems.forEach(function(item) {
    html +=
      '<div class="stat-item">' +
      '<div class="stat-num">' + item.value + '</div>' +
      '<div class="stat-key">' + item.key + '</div>' +
      '</div>';
  });
  $('stats-grid').innerHTML = html;

  resultCard.style.display = 'block';
  writeHint.style.display = 'none';
}

// === ====================== WRITE TO BASE ====================== ===
async function handleWrite() {
  if (!currentData) {
    showToast('请先抓取视频数据', 'error');
    return;
  }

  writeBtn.disabled = true;
  writeBtn.textContent = '⏳ 写入中...';

  try {
    if (typeof base !== 'undefined' && base.getActiveTable) {
      await writeToBase(currentData);
      showToast('✅ 数据已写入多维表格', 'success');
      showFieldMapping(currentData);
    } else {
      // Mock mode for local dev
      console.log('[Mock] Would write to base:', currentData);
      showToast('✅ (预览模式) 数据已模拟写入', 'success');
      showFieldMapping(currentData);
    }
  } catch (err) {
    console.error('[Write] Error:', err);
    showToast('写入失败: ' + (err.message || '未知错误'), 'error');
  } finally {
    writeBtn.disabled = false;
    writeBtn.textContent = '📝 写入多维表格';
  }
}

// === Write data to Feishu Base ===
async function writeToBase(data) {
  var activeTable = await base.getActiveTable();

  var fieldList = await activeTable.getFields();
  var existingFields = {};
  (fieldList || []).forEach(function(f) {
    existingFields[f.name || f.fieldName] = f;
  });

  var requiredFields = [
    { name: '博主名称', type: 1 },
    { name: '视频标题', type: 1 },
    { name: '视频描述', type: 1 },
    { name: '发布时间', type: 1 },
    { name: '播放量',   type: 2 },
    { name: '弹幕量',   type: 2 },
    { name: '点赞量',   type: 2 },
    { name: '投币量',   type: 2 },
    { name: '收藏量',   type: 2 },
    { name: '转发量',   type: 2 },
    { name: '评论数',   type: 2 },
    { name: '视频链接', type: 9 },
    { name: '平台',     type: 1 }
  ];

  var fieldIds = {};
  for (var i = 0; i < requiredFields.length; i++) {
    var f = requiredFields[i];
    if (existingFields[f.name]) {
      fieldIds[f.name] = existingFields[f.name].id || existingFields[f.name].fieldId;
    } else {
      try {
        var newField = await activeTable.addField({
          name: f.name,
          type: f.type
        });
        fieldIds[f.name] = newField.id || newField.fieldId;
      } catch (e) {
        console.warn('[Write] Failed to create field: ' + f.name, e);
      }
    }
  }

  var cells = {};
  function setCell(name, value) {
    if (fieldIds[name] && value !== null && value !== undefined) {
      cells[fieldIds[name]] = value;
    }
  }

  setCell('博主名称', data.ownerName);
  setCell('视频标题', data.title);
  setCell('视频描述', data.desc || '');
  setCell('发布时间', data.pubdateStr);
  setCell('播放量',   Number(data.stat.view) || 0);
  setCell('弹幕量',   Number(data.stat.danmaku) || 0);
  setCell('点赞量',   Number(data.stat.like) || 0);
  setCell('投币量',   Number(data.stat.coin) || 0);
  setCell('收藏量',   Number(data.stat.favorite) || 0);
  setCell('转发量',   Number(data.stat.share) || 0);
  setCell('评论数',   Number(data.stat.reply || data.stat.comment) || 0);
  setCell('视频链接', data.videoUrl || '');
  setCell('平台',     data.platformLabel);

  await activeTable.addRecord({ cells: cells });
}

// === Show field mapping hint ===
function showFieldMapping(data) {
  var fields = [
    '博主名称', '视频标题', '视频描述', '发布时间',
    '播放量', '弹幕量', '点赞量', '投币量', '收藏量', '转发量', '评论数',
    '视频链接', '平台'
  ];
  var html = '';
  fields.forEach(function(f) {
    html += '<span class="mapping-tag">' + f + '</span>';
  });
  $('field-mapping').innerHTML = html;
  writeHint.style.display = 'block';
}

// === Clear ===
function handleClear() {
  urlInput.value = '';
  currentData = null;
  resultCard.style.display = 'none';
  writeHint.style.display = 'none';
  hideStatus();
}

// === Enter key ===
urlInput.addEventListener('keydown', function(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    handleFetch();
  }
});

// === Button events ===
fetchBtn.addEventListener('click', handleFetch);
writeBtn.addEventListener('click', handleWrite);
clearBtn.addEventListener('click', handleClear);

// === Init ===
console.log('[视频数据抓取助手] Ready');
console.log('[视频数据抓取助手] API Base: ' + API_BASE);
console.log('[视频数据抓取助手] 支持: B站 (前端直接) | 抖音 (后端代理) | YouTube (需API Key)');
console.log('[视频数据抓取助手] 支持从抖音分享文本中自动提取链接');
