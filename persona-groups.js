// Membership uses SillyTavern's avatar IDs, never display names or list positions.
const builtins = [['all', '全部'], ['ungrouped', '未分组'], ['favorites', '收藏'], ['recent', '最近使用']];
const colors = ['#7b91db', '#45a58d', '#dc9261', '#bb80cb', '#d76e85'];
const rowSelector = '.avatar-container[data-avatar-id]';

export function filterPersonas(ids, library, active) {
    if (active === 'all') return ids;
    if (active === 'ungrouped') {
        const grouped = new Set(library.groups.flatMap(group => group.members));
        return ids.filter(id => !grouped.has(id));
    }
    const members = active === 'favorites' || active === 'recent'
        ? library[active] : library.groups.find(group => group.id === active)?.members;
    const included = new Set(members);
    return ids.filter(id => included.has(id));
}

export function updateMembership(groups, ids, changes) {
    const targets = new Set(ids);
    for (const group of groups) {
        // Untouched mixed checkboxes must preserve each persona's previous choices.
        if (!changes.has(group.id)) continue;
        group.members = changes.get(group.id)
            ? [...new Set([...group.members, ...targets])]
            : group.members.filter(id => !targets.has(id));
    }
}

export function recordRecent(library, id) {
    if (!id || library.recent[0] === id) return false;
    library.recent = [id, ...library.recent.filter(item => item !== id)].slice(0, 20);
    return true;
}

export function forgetPersona(library, id) {
    library.recent = library.recent.filter(item => item !== id);
    library.favorites = library.favorites.filter(item => item !== id);
    for (const group of library.groups) group.members = group.members.filter(item => item !== id);
}

function element(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function button(text, action, label = text) {
    const node = element('button', 'pfg-button', text);
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label', label);
    node.onclick = action;
    return node;
}

function dot(color) {
    const node = element('span', 'pfg-dot');
    node.style.backgroundColor = color;
    return node;
}

function openDialog(title) {
    const dialog = element('dialog', 'pfg-dialog');
    dialog.setAttribute('aria-label', title);
    const header = element('div', 'pfg-line');
    header.append(element('strong', '', title), button('✕', () => dialog.close(), '关闭'));
    const body = element('div', 'pfg-body');
    const footer = element('div', 'pfg-line');
    dialog.append(header, body, footer);
    // A dialog opened over the generator owns Escape, including on mobile.
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    return { dialog, body, footer };
}

function groupEditor(groups, onSave, group) {
    const form = element('form', 'pfg-editor');
    const color = element('input', '');
    color.type = 'color';
    color.value = group?.color ?? colors[groups.length % colors.length];
    color.setAttribute('aria-label', '分组颜色');
    const name = element('input', 'text_pole');
    name.placeholder = '新分组名称';
    name.setAttribute('aria-label', '分组名称');
    name.maxLength = 32;
    name.required = true;
    name.value = group?.name ?? '';
    name.oninput = () => name.setCustomValidity('');
    const submit = button(group ? '保存' : '新建');
    submit.type = 'submit';
    form.append(color, name, submit);
    form.onsubmit = event => {
        event.preventDefault();
        const value = name.value.trim();
        const existing = groups.some(item => item !== group && item.name === value)
            || builtins.some(([, label]) => label === value);
        if (!value || existing) {
            name.setCustomValidity(existing ? '分组名已存在' : '请输入分组名');
            name.reportValidity();
            return;
        }
        const item = group ?? { id: globalThis.crypto?.randomUUID?.() ?? 'group-' + Date.now(), members: [] };
        item.name = value;
        item.color = color.value;
        if (!group) groups.push(item);
        onSave(item);
        if (!group) {
            name.value = '';
            color.value = colors[groups.length % colors.length];
        }
    };
    return form;
}

export function initPersonaGroups({ host, settings, saveSettings, notify, subscribe, draftButton }) {
    const list = document.getElementById('user_avatar_block');
    const filters = host.personasFilter?.filterFunctions;
    if (!list || !filters || !host.getUserAvatars) throw new Error('缺少酒馆人设列表或筛选接口');
    const library = settings.personaLibrary ??= { groups: [], favorites: [], recent: [] };
    const { groups } = library;
    let active = 'all';
    let batch = false;
    const selected = new Set();
    let draft = new Set();

    const toolbar = element('div', 'pfg-toolbar');
    const tabs = element('div', 'pfg-tabs');
    const batchBar = element('div', 'pfg-actions');
    const empty = element('div', 'pfg-empty');
    empty.hidden = true;
    empty.setAttribute('role', 'status');
    const batchButton = button('批量', () => setBatch(!batch), '批量整理人设');
    toolbar.append(tabs, button('管理', manageGroups, '管理分组'), batchButton);
    list.before(toolbar, batchBar, empty);
    const rows = () => [...list.querySelectorAll(rowSelector)];

    // Filter after native search, before native sort and pagination.
    filters.personaForgeGroups = ids => {
        const result = filterPersonas(ids, library, active);
        empty.hidden = active === 'all' || result.length > 0;
        if (!empty.hidden) {
            if (document.getElementById('persona_search_bar')?.value.trim()) {
                empty.textContent = '当前分组没有匹配的人设，试试清空搜索。';
            } else {
                empty.textContent = {
                    favorites: '还没有收藏，点人设旁的星标即可收藏。',
                    ungrouped: '没有未分组的人设。',
                    recent: '还没有使用记录。',
                }[active] ?? '这个组还没有人设。切回「全部」，点「分组」或「批量」添加。';
            }
        }
        return result;
    };

    async function refresh() {
        try {
            // The host remembers the old page even when the new group has fewer pages.
            const pager = globalThis.jQuery?.('#persona_pagination_container');
            if (pager?.find('.paginationjs').length) pager.pagination('go', 1);
            await host.getUserAvatars(true);
        } catch (error) {
            notify('error', '人设列表刷新失败：' + error.message);
        }
    }

    function renderTabs() {
        const left = tabs.scrollLeft;
        tabs.replaceChildren();
        for (const [id, name, color] of [...builtins, ...groups.map(g => [g.id, g.name, g.color])]) {
            const chip = button(name, () => {
                if (active === id) return;
                active = id;
                for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab === chip));
                refresh();
            }, id === 'recent' ? '最近使用的 20 个人设，沿用酒馆排序' : name);
            if (color) chip.prepend(dot(color));
            chip.setAttribute('aria-pressed', String(active === id));
            tabs.append(chip);
        }
        tabs.scrollLeft = left;
        const names = groups.filter(g => draft.has(g.id)).map(g => g.name);
        draftButton.textContent = names.length ? '分组 · ' + names.join('、') : '选择分组（可选）';
    }

    function setBatch(enabled) {
        batch = enabled;
        if (!batch) selected.clear();
        batchButton.textContent = batch ? '退出' : '批量';
        batchButton.setAttribute('aria-pressed', String(batch));
        decorate();
    }

    function decorate() {
        batchBar.hidden = !batch;
        if (batch) {
            const assign = button('设置分组', () => choose([...selected]));
            assign.disabled = !selected.size;
            batchBar.replaceChildren(element('span', '', '已选 ' + selected.size), button('全选本页', () => {
                for (const row of rows()) selected.add(row.dataset.avatarId);
                decorate();
            }), button('清空', () => { selected.clear(); decorate(); }), assign);
        }
        for (const row of rows()) {
            const id = row.dataset.avatarId;
            let controls = row.querySelector('.pfg-controls');
            if (!controls) {
                controls = element('div', 'pfg-controls');
                controls.onclick = event => { if (!batch) event.stopPropagation(); };
                row.append(controls);
            }
            row.classList.toggle('pfg-picked', batch && selected.has(id));
            if (batch) {
                const check = button(selected.has(id) ? '✓' : '＋', null, '选择人设');
                check.setAttribute('aria-pressed', String(selected.has(id)));
                controls.replaceChildren(check);
                continue;
            }
            const favorite = library.favorites.includes(id);
            const star = button(favorite ? '★' : '☆', () => {
                if (favorite) library.favorites = library.favorites.filter(item => item !== id);
                else library.favorites.push(id);
                saveSettings();
                decorate();
                if (active === 'favorites') refresh();
            }, favorite ? '取消收藏' : '收藏');
            star.classList.add('pfg-star');
            star.setAttribute('aria-pressed', String(favorite));
            const assigned = groups.filter(g => g.members.includes(id));
            const edit = button('分组', () => choose([id]), assigned.map(g => g.name).join('、') || '设置分组');
            if (assigned.length) edit.prepend(dot(assigned[0].color));
            controls.replaceChildren(star, edit);
        }
    }

    function manageGroups() {
        const { dialog, body, footer } = openDialog('管理分组');
        function render() {
            body.replaceChildren();
            for (const group of groups) {
                const form = groupEditor(groups, () => {
                    changed();
                    notify('success', '已保存分组');
                }, group);
                const remove = button('删除', () => {
                    if (!window.confirm('删除分组「' + group.name + '」？组内人设会保留。')) return;
                    groups.splice(groups.indexOf(group), 1);
                    draft.delete(group.id);
                    if (active === group.id) active = 'all';
                    changed();
                    render();
                    refresh();
                });
                form.append(remove);
                body.append(form);
            }
            if (!groups.length) body.append(element('span', 'pfg-muted', '新建分组后，点人设旁的「分组」或批量整理。'));
        }
        render();
        footer.append(groupEditor(groups, () => { changed(); render(); body.scrollTop = body.scrollHeight; }));
        dialog.showModal();
    }

    function changed() {
        saveSettings();
        renderTabs();
        decorate();
    }

    function choose(ids) {
        const isDraft = !ids;
        const title = isDraft ? '新 U 分组' : '设置分组 · ' + ids.length + ' 个人设';
        const { dialog, body, footer } = openDialog(title);
        const pending = [...groups];
        const changes = new Map();
        const hint = element('span', 'pfg-muted', ids?.length > 1
            ? '横线表示部分已加入。不改动的分组会保留原状。' : '可多选，也可以不分组。');
        const options = element('div', 'pfg-options');
        function addOption(group, created = false) {
            const label = element('label', 'pfg-option');
            const input = element('input', '');
            input.type = 'checkbox';
            const count = ids?.filter(id => group.members.includes(id)).length;
            input.checked = created || (isDraft ? draft.has(group.id) : count === ids.length);
            input.indeterminate = !isDraft && count > 0 && count < ids.length;
            if (created) changes.set(group.id, true);
            input.onchange = () => changes.set(group.id, input.checked);
            label.append(input, dot(group.color), element('span', '', group.name));
            options.append(label);
        }
        for (const group of pending) addOption(group);
        body.append(hint, options, groupEditor(pending, item => {
            addOption(item, true);
            body.scrollTop = body.scrollHeight;
        }));
        const confirm = button('完成', () => {
            groups.push(...pending.slice(groups.length));
            if (isDraft) {
                draft = new Set(groups.filter(g => changes.get(g.id) ?? draft.has(g.id)).map(g => g.id));
            } else {
                updateMembership(groups, ids, changes);
                if (batch) setBatch(false);
                if (!['all', 'favorites', 'recent'].includes(active)) refresh();
            }
            changed();
            dialog.close();
        });
        confirm.classList.add('pfg-confirm');
        footer.append(button('取消', () => dialog.close()), confirm);
        dialog.showModal();
    }

    // Stop the host's delegated avatar click only when using grouping controls.
    list.addEventListener('click', event => {
        const row = event.target.closest(rowSelector);
        if (!row) return;
        if (batch) {
            event.stopPropagation();
            const id = row.dataset.avatarId;
            if (selected.has(id)) selected.delete(id);
            else selected.add(id);
            decorate();
        } else {
            // Older versions have no PERSONA_CHANGED event.
            setTimeout(() => remember(host.user_avatar), 0);
        }
    });
    bindLongPress(list, id => { if (!batch) choose([id]); });
    new MutationObserver(decorate).observe(list, { childList: true });
    function remember(id) {
        if (!recordRecent(library, id)) return;
        saveSettings();
        if (active === 'recent') refresh();
    }
    subscribe('PERSONA_CHANGED', remember);
    subscribe('PERSONA_DELETED', ({ avatarId }) => {
        forgetPersona(library, avatarId);
        selected.delete(avatarId);
        changed();
    });
    remember(host.user_avatar);
    draftButton.hidden = false;
    draftButton.onclick = () => choose(null);
    renderTabs();
    setBatch(false);
    return {
        getDraft: () => draft,
        assignNew(id, selection) {
            if (!selection?.size) return;
            updateMembership(groups, [id], new Map([...selection].map(key => [key, true])));
            if (draft === selection) draft = new Set();
            renderTabs();
        },
    };
}

function bindLongPress(list, open) {
    let press;
    let heldRow;
    function cancel() {
        clearTimeout(press?.timer);
        press = null;
    }
    list.addEventListener('pointerdown', event => {
        cancel();
        heldRow = null;
        const row = event.target.closest(rowSelector);
        if (!row || event.pointerType === 'mouse' || !event.isPrimary || event.target.closest('button')) return;
        const timer = setTimeout(() => {
            cancel();
            if (!row.isConnected) return;
            heldRow = row;
            open(row.dataset.avatarId);
        }, 500);
        press = { timer, x: event.clientX, y: event.clientY };
    });
    list.addEventListener('pointermove', event => {
        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancel();
    });
    for (const type of ['pointerup', 'pointercancel', 'scroll']) list.addEventListener(type, cancel);
    list.addEventListener('contextmenu', event => {
        if (press || heldRow?.contains(event.target)) event.preventDefault();
    });
    list.addEventListener('click', event => {
        if (!heldRow?.contains(event.target)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        heldRow = null;
    }, true);
}
