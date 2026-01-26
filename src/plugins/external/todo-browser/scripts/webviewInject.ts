export const CORE_SCRIPT = `
(function() {
  if (window.__todoBrowserInited) return;
  window.__todoBrowserInited = true;

  // CSS injection
  const style = document.createElement('style');
  style.innerHTML = \`
    .todo-bg-highlight { 
      outline: 2px dashed #f14c4c !important; 
      cursor: crosshair !important; 
      background: rgba(241, 76, 76, 0.1) !important; 
    }
    .todo-active-node {
      box-shadow: inset 0 0 0 4px #007acc !important;
      outline: none !important;
      transition: box-shadow 0.2s ease-in-out !important;
    }
    .todo-marker { 
      position: absolute; 
      background: #f14c4c; 
      color: white; 
      width: 24px; 
      height: 24px; 
      line-height: 24px;
      text-align: center; 
      border-radius: 50%; 
      font-size: 14px; 
      z-index: 2147483647; 
      pointer-events: auto; 
      cursor: pointer; 
      box-shadow: 0 2px 5px rgba(0,0,0,0.3);
      font-family: sans-serif;
      font-weight: bold;
    }
    .todo-marker:hover::after {
      content: attr(data-note);
      position: absolute;
      top: 100%;
      left: 50%;
      transform: translateX(-50%);
      background: #313131;
      color: #ccc;
      padding: 6px 12px;
      border: 1px solid #454545;
      border-radius: 4px;
      white-space: pre-wrap;
      margin-top: 5px;
      font-size: 13px;
      font-weight: normal;
      min-width: 150px;
      max-width: 300px;
      word-break: break-all;
      z-index: 1000;
      box-shadow: 0 4px 8px rgba(0,0,0,0.3);
      text-align: left;
    }
    #todo-browser-inspector-label {
      position: fixed;
      padding: 6px 12px;
      background: rgba(0, 0, 0, 0.9);
      color: #eee;
      border: 1px solid #444;
      border-radius: 4px;
      font-size: 12px;
      pointer-events: none;
      z-index: 2147483647;
      word-break: break-all;
      white-space: pre-wrap;
      font-family: "Cascadia Code", "Consolas", monospace;
      display: none;
      max-width: min(450px, calc(100vw - 40px));
      box-shadow: 0 4px 12px rgba(0,0,0,0.5);
      line-height: 1.4;
    }
  \`;
  document.head.appendChild(style);

  // Inspector Label Element
  const labelEl = document.createElement('div');
  labelEl.id = 'todo-browser-inspector-label';
  document.body.appendChild(labelEl);

  // Selector Generator
  function getPath(element) {
      if (element.id !== '') return "#" + CSS.escape(element.id);
      if (element === document.body) return element.tagName;
      var ix = 0;
      var siblings = element.parentNode.childNodes;
      for (var i = 0; i < siblings.length; i++) {
          var sibling = siblings[i];
          if (sibling === element) return getPath(element.parentNode) + '>' + element.tagName + ':nth-of-type(' + (ix + 1) + ')';
          if (sibling.nodeType === 1 && sibling.tagName === element.tagName) ix++;
      }
  }

  function getLabelText(el) {
    const clone = el.cloneNode(false);
    if (clone.classList && clone.classList.contains('todo-bg-highlight')) {
      clone.classList.remove('todo-bg-highlight');
    }
    if (clone.classList && clone.classList.contains('todo-active-node')) {
      clone.classList.remove('todo-active-node');
    }
    return clone.outerHTML;
  }

  const isVisible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none') return false;
    if (style.visibility === 'hidden') return false;
    if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
    return true;
  };

  const getEffectiveNode = (selector) => {
    try {
      let el = document.querySelector(selector);
      if (!el) return null;
      let current = el;
      while (current && current !== document.body && current !== document.documentElement) {
        if (isVisible(current)) return current;
        current = current.parentElement;
      }
      return isVisible(document.body) ? document.body : null;
    } catch(e) { return null; }
  };

  let highlighted = null;
  window.__setInspectMode = (val) => {
    window.__inspectMode = val;
    if (!val) {
      if (highlighted) {
        highlighted.classList.remove('todo-bg-highlight');
        highlighted = null;
      }
      labelEl.style.display = 'none';
    }
  };

  function updateLabelPos(e) {
    if (!window.__inspectMode) return;
    
    const offset = 15;
    const padding = 20;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    
    labelEl.style.display = 'block';
    
    let x = e.clientX + offset;
    let y = e.clientY + offset;
    
    const rect = labelEl.getBoundingClientRect();
    if (x + rect.width > vw - padding) x = e.clientX - rect.width - offset;
    if (y + rect.height > vh - padding) y = e.clientY - rect.height - offset;
    x = Math.max(padding, Math.min(x, vw - rect.width - padding));
    y = Math.max(padding, Math.min(y, vh - rect.height - padding));

    labelEl.style.left = x + 'px';
    labelEl.style.top = y + 'px';
  }

  document.addEventListener('mouseover', (e) => {
    if (!window.__inspectMode) return;
    e.stopPropagation();
    if (highlighted) highlighted.classList.remove('todo-bg-highlight');
    highlighted = e.target;
    if (highlighted) highlighted.classList.add('todo-bg-highlight');

    labelEl.innerText = getLabelText(e.target);
    updateLabelPos(e);
  });

  document.addEventListener('mousemove', (e) => {
    updateLabelPos(e);
  });

  document.addEventListener('mousedown', (e) => {
    if (window.__inspectMode) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const target = e.target;
      if (target.classList) {
        target.classList.remove('todo-bg-highlight');
        target.classList.remove('todo-active-node');
      }
      const selector = getPath(target);
      const label = getLabelText(target);
      console.log('__TODO_BROWSER_ADD:' + JSON.stringify({ selector, label }));
    }
  }, true);

  window.__setActiveNode = (selector) => {
    document.querySelectorAll('.todo-active-node').forEach(el => el.classList.remove('todo-active-node'));
    if (!selector) return;
    const el = getEffectiveNode(selector);
    if (el) {
      el.classList.add('todo-active-node');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  let lastItems = [];
  let lastActiveId = null;
  let markerEl = null;
  let lastActiveNode = null;

  window.__renderMarkers = (items, activeId) => {
    lastItems = items;
    lastActiveId = activeId;
    updateMarkerImmediate();
  };

  function updateMarkerImmediate() {
    if (!lastActiveId || !lastItems.length) {
      if (markerEl) {
        markerEl.remove();
        markerEl = null;
      }
      if (lastActiveNode) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
      return;
    }

    const item = lastItems.find(i => i.id === lastActiveId);
    if (!item) {
      if (markerEl) markerEl.style.display = 'none';
      if (lastActiveNode) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
      return;
    }

    const el = getEffectiveNode(item.selector);
    if (el) {
      if (!markerEl) {
        markerEl = document.createElement('div');
        markerEl.className = 'todo-marker';
        markerEl.innerText = 'T';
        document.body.appendChild(markerEl);
      }
      
      const rect = el.getBoundingClientRect();
      markerEl.style.display = 'block';
      markerEl.title = '';
      markerEl.setAttribute('data-note', item.note);
      markerEl.style.top = (rect.top + window.scrollY - 12) + 'px';
      markerEl.style.left = (rect.right + window.scrollX - 12) + 'px';
      
      if (lastActiveNode && lastActiveNode !== el) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
      if (!el.classList.contains('todo-active-node')) {
        el.classList.add('todo-active-node');
        lastActiveNode = el;
      }
    } else {
      if (markerEl) markerEl.style.display = 'none';
      if (lastActiveNode) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
    }
  }

  setInterval(updateMarkerImmediate, 500);
})();
`