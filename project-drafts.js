/* The draft index and its records are changed in the same IndexedDB transaction. */
(function (global) {
  'use strict';

  const INDEX_ID = 'workshop-draft-index';
  const PREFIX = 'draft:';
  const LEGACY_ID = 'autosave';

  function headId(projectId) { return PREFIX + projectId; }
  function previousId(projectId) { return headId(projectId) + ':previous'; }

  function metadata(record, kind) {
    return {
      id: record.id,
      projectId: record.projectId,
      revision: record.revision,
      token: record.token,
      name: record.name,
      savedAt: record.savedAt,
      kind: kind
    };
  }

  function createProjectDrafts(openDatabase, storeName, readRecord, generateId) {
    function transaction(mode, action) {
      return openDatabase().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction(storeName, mode);
          let result;
          tx.oncomplete = function () { resolve(result); };
          tx.onerror = tx.onabort = function () { reject(tx.error || new Error('草稿存储操作失败')); };
          action(tx.objectStore(storeName), function (value) { result = value; });
        });
      });
    }

    function isDraftKey(key) {
      return key === LEGACY_ID || key === INDEX_ID || (typeof key === 'string' && key.startsWith(PREFIX));
    }

    function list() {
      const index = transaction('readonly', function (objects, complete) {
        const request = objects.get(INDEX_ID);
        request.onsuccess = function () { complete(request.result?.entries || []); };
      });
      return Promise.all([index, readRecord(LEGACY_ID)]).then(function ([entries, legacy]) {
        const items = entries.slice();
        if (legacy?.payload) items.push(metadata(legacy, 'legacy'));
        return items.sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
      });
    }

    function stageRevision(objects, entries, projectId, current, snapshot) {
      const latest = {
        id: headId(projectId), projectId, token: generateId(), revision: (current?.revision || 0) + 1,
        name: snapshot.name, savedAt: Date.now(), payload: { ...snapshot.payload, projectId }
      };
      const refreshed = entries.filter((item) => item.id !== latest.id && item.id !== previousId(projectId));
      if (current) {
        const previous = { ...current, id: previousId(projectId) };
        objects.put(previous);
        refreshed.push(metadata(previous, 'previous'));
      }
      objects.put(latest);
      const saved = metadata(latest, 'latest');
      refreshed.push(saved);
      return { entries: refreshed, saved };
    }

    function save(projectId, baseToken, snapshot) {
      return transaction('readwrite', function (objects, complete) {
        const indexRequest = objects.get(INDEX_ID);
        const headRequest = objects.get(headId(projectId));
        headRequest.onsuccess = function () {
          const current = headRequest.result;
          const conflict = (current?.token ?? null) !== baseToken;
          const id = conflict ? generateId() : projectId;
          const result = stageRevision(objects, indexRequest.result?.entries || [], id, conflict ? undefined : current, snapshot);
          objects.put({ id: INDEX_ID, entries: result.entries });
          complete({ ...result.saved, conflict });
        };
      });
    }

    function saveLinked(parent, child) {
      if (parent.projectId === child.projectId) return Promise.reject(new Error('母图和子图需要不同工程'));
      return transaction('readwrite', function (objects, complete) {
        const index = objects.get(INDEX_ID);
        const parentHead = objects.get(headId(parent.projectId));
        const childHead = objects.get(headId(child.projectId));
        childHead.onsuccess = function () {
          const oldParent = parentHead.result;
          const oldChild = childHead.result;
          if (!oldParent || !oldChild || oldParent.token !== parent.token || oldChild.token !== child.token) {
            complete({ conflict: true });
            return;
          }
          const parentResult = stageRevision(objects, index.result?.entries || [], parent.projectId, oldParent, parent.snapshot);
          const childResult = stageRevision(objects, parentResult.entries, child.projectId, oldChild, child.snapshot);
          objects.put({ id: INDEX_ID, entries: childResult.entries });
          complete({ parent: parentResult.saved, child: childResult.saved });
        };
      });
    }

    function remove(item) {
      return transaction('readwrite', function (objects, complete) {
        const indexRequest = objects.get(INDEX_ID);
        const request = objects.get(item.id);
        request.onsuccess = function () {
          const record = request.result;
          if (!record || record.token !== item.token) {
            complete(false);
            return;
          }
          objects.delete(item.id);
          const entries = indexRequest.result?.entries || [];
          objects.put({
            id: INDEX_ID,
            entries: entries.filter(function (entry) { return entry.id !== item.id; })
          });
          complete(true);
        };
      });
    }

    return { isDraftKey, list, save, saveLinked, remove, read: readRecord, latest(projectId) { return readRecord(headId(projectId)); } };
  }

  global.createProjectDrafts = createProjectDrafts;
})(window);
