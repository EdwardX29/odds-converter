const ODDS_REGEX = /([+\-−–])(\d{3,})/g;
const PROBABILITY_SUFFIX_REGEX = / \(\d*\.?\d+%\)/g;
const MINUS_SIGN_REGEX = /[−–]/g;
const EXCLUDED_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEXTAREA",
  "INPUT",
  "OPTION",
]);

let isActive = false;
let observer = null;

// Replacer function that takes in "+140", "-350", etc.
// Returns the replacement string eg. "+140 (41.7%)"
function replacer(match) {
  const normalizedMatch = match.replace(MINUS_SIGN_REGEX, "-");
  const num = parseInt(normalizedMatch.slice(1), 10);
  let replacement = "";
  if (normalizedMatch[0] === "-") {
    replacement = ((num / (num + 100)) * 100).toFixed(1);
  } else {
    replacement = ((100 / (num + 100)) * 100).toFixed(1);
  }
  return match + " (" + replacement + "%)";
}

function shouldSkipTextNode(textNode) {
  if (!textNode || textNode.nodeType !== Node.TEXT_NODE || !textNode.parentElement) {
    return true;
  }
  return EXCLUDED_TAGS.has(textNode.parentElement.tagName);
}

function transformTextNode(textNode, active) {
  if (shouldSkipTextNode(textNode)) {
    return;
  }

  const sourceText = textNode.data;
  const normalizedSourceText = sourceText.replace(MINUS_SIGN_REGEX, "-");
  const nextText = active
    ? normalizedSourceText
        .replace(PROBABILITY_SUFFIX_REGEX, "")
        .replace(ODDS_REGEX, replacer)
    : sourceText.replace(PROBABILITY_SUFFIX_REGEX, "");

  if (nextText !== sourceText) {
    textNode.data = nextText;
  }
}

function processNodeTree(rootNode, active) {
  if (!rootNode) {
    return;
  }

  if (rootNode.nodeType === Node.TEXT_NODE) {
    transformTextNode(rootNode, active);
    return;
  }

  if (rootNode.nodeType !== Node.ELEMENT_NODE || EXCLUDED_TAGS.has(rootNode.tagName)) {
    return;
  }

  const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
  let currentNode = walker.nextNode();
  while (currentNode) {
    transformTextNode(currentNode, active);
    currentNode = walker.nextNode();
  }
}

function replaceAllText(active) {
  processNodeTree(document.body, active);
}

function disconnectObserver() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
}

function observeMutations() {
  if (!document.body || observer) {
    return;
  }

  observer = new MutationObserver((mutations) => {
    if (!isActive) {
      return;
    }

    for (let i = 0; i < mutations.length; i++) {
      const mutation = mutations[i];

      if (mutation.type === "characterData") {
        transformTextNode(mutation.target, true);
        continue;
      }

      if (mutation.type === "childList") {
        for (let j = 0; j < mutation.addedNodes.length; j++) {
          processNodeTree(mutation.addedNodes[j], true);
        }
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

function setActive(nextActive) {
  isActive = nextActive;
  replaceAllText(isActive);

  if (isActive) {
    observeMutations();
  } else {
    disconnectObserver();
  }
}

chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
  const activate = request.action === "activate";
  setActive(activate);
  sendResponse({ isActive: activate });
  return true;
});

function onPageLoaded() {
  chrome.storage.sync.get(["isActive"], function (result) {
    if (result && result.isActive) {
      setActive(true);
    }
  });
}

onPageLoaded();
