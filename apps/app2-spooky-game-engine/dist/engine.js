// Gothic Narrative Engine - Game Logic

let currentScene = null;
let playerState = {
  currentScene: 'start',
  inventory: [],
  stats: { sanity: 100, courage: 50, knowledge: 0, suspicion: 0 },
  flags: {},
  choicesMade: []
};

const appEl = document.getElementById('app');
const lightningFlash = document.getElementById('lightning-flash');
const notificationEl = document.getElementById('notification');

function showNotification(text, duration = 2000) {
  notificationEl.innerHTML = `<div class="notification-text">${text}</div>`;
  notificationEl.style.display = 'block';
  setTimeout(() => {
    notificationEl.style.display = 'none';
  }, duration);
}

function triggerLightning() {
  lightningFlash.classList.add('active');
  setTimeout(() => lightningFlash.classList.remove('active'), 200);
  setTimeout(() => { lightningFlash.classList.add('active'); setTimeout(() => lightningFlash.classList.remove('active'), 100); }, 200);
}

function hasItem(item) {
  return playerState.inventory.includes(item);
}

function hasAllItems(items) {
  if (!items) return true;
  const itemList = items.split(',');
  return itemList.every(item => playerState.inventory.includes(item.trim()));
}

function canMakeChoice(choice) {
  // Check item requirements
  if (choice.requires_item && !hasAllItems(choice.requires_item)) {
    return false;
  }
  // Check flag requirements
  if (choice.requires_flag && !playerState.flags[choice.requires_flag]) {
    return false;
  }
  return true;
}

function addItem(item) {
  if (!item) return;
  const items = item.split(',');
  items.forEach(i => {
    const trimmed = i.trim();
    if (trimmed && !playerState.inventory.includes(trimmed)) {
      playerState.inventory.push(trimmed);
      showNotification(`Item acquired: ${trimmed.replace(/_/g, ' ')}`);
    }
  });
}

function applyStatChange(statChange) {
  if (!statChange) return;
  for (const [stat, change] of Object.entries(statChange)) {
    if (playerState.stats[stat] !== undefined) {
      playerState.stats[stat] = Math.max(0, Math.min(100, playerState.stats[stat] + change));
    }
  }
}

function setFlag(flag) {
  if (flag) {
    playerState.flags[flag] = true;
  }
}

function renderScene() {
  if (!currentScene) return;
  
  // Trigger lightning randomly
  if (Math.random() > 0.7) setTimeout(triggerLightning, 500);
  
  const choicesHtml = currentScene.choices.map(choice => {
    const canChoose = canMakeChoice(choice);
    const disabledClass = canChoose ? '' : 'disabled';
    const requirementText = choice.requirement_text || '';
    
    return `
      <button class="choice-button ${disabledClass}" 
              onclick="${canChoose ? `makeChoice('${choice.consequence}', '${choice.gives_item || ''}', '${choice.flag || ''}', '${JSON.stringify(choice.stat_change || {}).replace(/'/g, "\\'")}')` : 'return false;'}">
        <span class="choice-button-inner">
          <svg class="choice-button-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          ${choice.text}
          ${requirementText ? `<span class="choice-requirement">${requirementText}</span>` : ''}
        </span>
      </button>
    `;
  }).join('');

  const inventoryHtml = playerState.inventory.length === 0 
    ? '<div class="inventory-item" style="opacity: 0.5;">Empty</div>' 
    : playerState.inventory.map(item => `<div class="inventory-item">${item.replace(/_/g, ' ')}</div>`).join('');

  appEl.innerHTML = `
    <div class="gothic-container">
      <div class="stats-panel">
        <div class="stat-item"><span class="stat-label">Sanity <span class="stat-value">${playerState.stats.sanity}</span></span><div class="stat-bar"><div class="stat-bar-fill" style="width: ${playerState.stats.sanity}%"></div></div></div>
        <div class="stat-item"><span class="stat-label">Courage <span class="stat-value">${playerState.stats.courage}</span></span><div class="stat-bar"><div class="stat-bar-fill" style="width: ${playerState.stats.courage}%"></div></div></div>
        <div class="stat-item"><span class="stat-label">Knowledge <span class="stat-value">${playerState.stats.knowledge}</span></span><div class="stat-bar"><div class="stat-bar-fill" style="width: ${playerState.stats.knowledge}%"></div></div></div>
        <div class="stat-item"><span class="stat-label">Suspicion <span class="stat-value">${playerState.stats.suspicion}</span></span><div class="stat-bar"><div class="stat-bar-fill" style="width: ${playerState.stats.suspicion}%"></div></div></div>
      </div>
      <div class="story-panel fade-in">
        <h2 class="scene-title">${currentScene.title}</h2>
        <div class="scene-description">${currentScene.description}</div>
        <div class="choices-container">${currentScene.is_ending ? `<div class="ending-panel"><div class="ending-type ${currentScene.ending_type}">${currentScene.ending_type?.toUpperCase()} ENDING</div><div style="margin-top: 20px;"><button class="choice-button" onclick="restartStory()"><span class="choice-button-inner"><svg class="choice-button-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>Begin Again</span></button></div></div>` : choicesHtml}</div>
      </div>
      <div class="inventory-panel">
        <div class="inventory-title">Inventory</div>
        ${inventoryHtml}
      </div>
    </div>
  `;
}

function makeChoice(consequence, givesItem, flag, statChangeStr) {
  // Parse stat change
  let statChange = null;
  try {
    statChange = JSON.parse(statChangeStr);
  } catch (e) {
    statChange = null;
  }
  
  // Add items to inventory
  if (givesItem) {
    addItem(givesItem);
  }
  
  // Apply stat changes
  applyStatChange(statChange);
  
  // Set flags
  setFlag(flag);
  
  // Store choice made
  playerState.choicesMade.push(consequence);
  
  // Update stats for any choice
  playerState.stats.courage = Math.min(100, playerState.stats.courage + 2);
  playerState.stats.suspicion = Math.min(100, playerState.stats.suspicion + 5);
  
  // Move to next scene
  if (DEMO_STORY[consequence]) {
    currentScene = DEMO_STORY[consequence];
    
    // Apply scene-level stat changes
    if (currentScene.stat_change) {
      applyStatChange(currentScene.stat_change);
    }
    
    // Apply scene-level flags
    if (currentScene.flag) {
      setFlag(currentScene.flag);
    }
  } else {
    // Default to neutral ending if scene not found
    currentScene = DEMO_STORY.neutral_ending;
  }
  
  renderScene();
}

function restartStory() {
  currentScene = DEMO_STORY.start;
  playerState = {
    currentScene: 'start',
    inventory: [],
    stats: { sanity: 100, courage: 50, knowledge: 0, suspicion: 0 },
    flags: {},
    choicesMade: []
  };
  renderScene();
}

// Expose functions to global scope
window.makeChoice = makeChoice;
window.restartStory = restartStory;

// Initialize game
currentScene = DEMO_STORY.start;
renderScene();

