import React, { useEffect, useRef, useState } from 'react';

type ExportTab = 'glsl' | 'three' | 'json';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  standaloneShader: string;
  threeJsSnippet: string;
  graphJson: string;
  feedback: string | null;
  onImportJson: (rawJson: string) => { ok: boolean; error?: string };
  onCopyText: (label: string, text: string) => void;
  onDownloadJson: () => void;
}

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onClose,
  standaloneShader,
  threeJsSnippet,
  graphJson,
  feedback,
  onImportJson,
  onCopyText,
  onDownloadJson,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<ExportTab>('glsl');
  const [jsonDraft, setJsonDraft] = useState<string>(graphJson);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  useEffect(() => {
    setJsonDraft(graphJson);
    setImportError(null);
    if (!open) setImportSuccess(null);
  }, [graphJson, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Progressive enhancement fallback for light-dismiss where closedby="any" is unsupported (Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleApplyJson = () => {
    setImportError(null);
    setImportSuccess(null);
    const res = onImportJson(jsonDraft);
    if (!res.ok) {
      setImportError(res.error ?? 'Failed to import graph JSON.');
    } else {
      setImportSuccess('Graph loaded into workspace.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      setJsonDraft(text);
      const res = onImportJson(text);
      if (!res.ok) {
        setImportError(res.error ?? 'Invalid shader graph JSON file.');
        setImportSuccess(null);
      } else {
        setImportError(null);
        setImportSuccess(`Loaded "${file.name}"`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const currentCode =
    activeTab === 'glsl'
      ? standaloneShader
      : activeTab === 'three'
        ? threeJsSnippet
        : jsonDraft;

  return (
    <dialog
      ref={dialogRef}
      className="sl-modal"
      aria-labelledby="sl-export-dialog-title"
      {...({ closedby: 'any' } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
    >
      <div className="sl-modal-header">
        <div>
          <h1 id="sl-export-dialog-title" className="sl-modal-title">
            Export
          </h1>
          <p className="sl-modal-sub">
            Copy shader code or save and load your graph.
          </p>
        </div>
        <form method="dialog">
          <button
            type="submit"
            value="close"
            className="sl-modal-close"
            aria-label="Close export dialog"
          >
            ✕
          </button>
        </form>
      </div>

      <div className="sl-modal-tabs" role="tablist" aria-label="Export format">
        <button
          type="button"
          role="tab"
          aria-label="Standalone GLSL 3.00"
          aria-selected={activeTab === 'glsl'}
          className={`sl-tab-btn ${activeTab === 'glsl' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('glsl')}
        >
          GLSL
        </button>
        <button
          type="button"
          role="tab"
          aria-label="Three.js ShaderMaterial"
          aria-selected={activeTab === 'three'}
          className={`sl-tab-btn ${activeTab === 'three' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('three')}
        >
          Three.js
        </button>
        <button
          type="button"
          role="tab"
          aria-label="Save / Load JSON Graph"
          aria-selected={activeTab === 'json'}
          className={`sl-tab-btn ${activeTab === 'json' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('json')}
        >
          Graph JSON
        </button>
      </div>

      <div className="sl-modal-body">
        {activeTab !== 'json' ? (
          <pre className="sl-code-viewer" data-testid="live-code-viewer">
            <code>{currentCode}</code>
          </pre>
        ) : (
          <div className="sl-json-editor-wrap">
            <textarea
              className="sl-json-textarea"
              value={jsonDraft}
              onChange={(e) => {
                setJsonDraft(e.target.value);
                setImportError(null);
                setImportSuccess(null);
              }}
              placeholder="Paste graph JSON here or load a file."
              spellCheck={false}
              aria-label="Shader graph JSON payload"
            />
            {importError && (
              <div className="sl-json-feedback is-error" role="alert">
                {importError}
              </div>
            )}
            {importSuccess && (
              <div className="sl-json-feedback is-ok" role="status">
                {importSuccess}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="sl-modal-footer">
        {feedback && <span className="sl-copied-toast" role="status">{feedback}</span>}
        {activeTab === 'json' ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              onChange={handleFileUpload}
            />
            <button
              type="button"
              className="sl-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              Load JSON file
            </button>
            <button
              type="button"
              className="sl-btn"
              onClick={onDownloadJson}
            >
              Download JSON
            </button>
            <button
              type="button"
              className="sl-btn is-primary"
              onClick={handleApplyJson}
            >
              Apply JSON to Graph
            </button>
          </>
        ) : (
          <button
            type="button"
            autoFocus
            className="sl-btn is-primary"
            onClick={() =>
              onCopyText(
                activeTab === 'glsl' ? 'GLSL Fragment Shader' : 'Three.js Snippet',
                currentCode
              )
            }
          >
            Copy to Clipboard
          </button>
        )}
      </div>
    </dialog>
  );
};
