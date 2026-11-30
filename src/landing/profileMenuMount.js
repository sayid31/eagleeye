// src/landing/profileMenuMount.js
/**
 * DOM wiring of the header profile menu. Rules live in profileMenu.js; this file builds the nodes and routes events.
 *
 * @module landing/profileMenuMount
 */

import { itemKeyAction, PROFILE_COPY, triggerKeyAction } from './profileMenu.js';

let menuSeq = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Avatar disc: initials always underneath (painted by CSS from `data-initials`, so the button has no text content
 * that could disagree with its aria-label), the photo on top and removed on error (no broken-image icon).
 */
function avatarNode(model) {
  const disc = el('span', 'ld-avatar');
  disc.dataset.initials = model.initials;
  disc.setAttribute('aria-hidden', 'true');
  if (model.avatarSrc) {
    const img = el('img', 'ld-avatar__img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.remove());
    img.src = model.avatarSrc;
    disc.append(img);
  }
  return disc;
}

/**
 * Build the profile menu and return its root element.
 * @param {import('./profileMenu.js').ProfileModel} model
 * @param {{onSignOut: (opener: HTMLButtonElement) => void}} handlers `onSignOut` gets the menu's trigger button: it is what should regain focus after a dismissed confirmation.
 * @returns {HTMLElement}
 */
export function createProfileMenu(model, { onSignOut }) {
  menuSeq += 1;
  const menuId = `ld-profile-menu-${menuSeq}`;
  const root = el('div', 'ld-profile');
  const trigger = el('button', 'ld-profile__btn');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', menuId);
  trigger.setAttribute('aria-label', model.triggerLabel);
  trigger.append(avatarNode(model));

  const menu = el('div', 'ld-profile__menu');
  menu.id = menuId;
  menu.hidden = true;
  const name = el('span', 'ld-profile__name', model.name);
  name.title = model.name;
  const email = el('span', 'ld-profile__meta', model.email);
  email.title = model.email;
  const who = el('div', 'ld-profile__who');
  who.append(name, email, el('span', 'ld-profile__role', model.roleLabel));
  const list = el('div', 'ld-profile__list');
  list.setAttribute('role', 'menu');
  list.setAttribute('aria-label', PROFILE_COPY.menuLabel);
  const items = model.items.map((item) => {
    const isAction = 'action' in item;
    const node = el(isAction ? 'button' : 'a', 'ld-profile__item', item.label);
    if (isAction) {
      node.type = 'button';
      node.addEventListener('click', () => { close(false); onSignOut(trigger); });
    } else {
      node.href = item.href;
    }
    node.setAttribute('role', 'menuitem');
    node.tabIndex = -1;
    return node;
  });
  list.append(...items);
  menu.append(who, list);
  root.append(trigger, menu);

  const isOpen = () => !menu.hidden;
  const close = (returnFocus) => {
    if (!isOpen()) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) trigger.focus();
  };
  const open = (index) => {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    items[index]?.focus();
  };
  trigger.addEventListener('click', () => (isOpen() ? close(false) : open(0)));
  trigger.addEventListener('keydown', (event) => {
    const action = triggerKeyAction(event.key);
    if (!action) return;
    event.preventDefault();
    open(action === 'open-last' ? items.length - 1 : 0);
  });
  menu.addEventListener('keydown', (event) => {
    const action = itemKeyAction(event.key, items.indexOf(document.activeElement), items.length);
    if (!action) return;
    if (action.type === 'focus') {
      event.preventDefault();
      items[action.index].focus();
    } else {
      // Esc here is for this menu only; the narrow-screen header menu also listens for it on `document`.
      if (action.returnFocus) { event.preventDefault(); event.stopPropagation(); }
      close(action.returnFocus);
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (isOpen() && !root.contains(event.target)) close(false);
  });
  return root;
}
