import { useEffect, useState } from "react";
import { Modal } from "./Modal.jsx";

export function SourceDialog({ source, onClose }) {
  const [objectUrl, setObjectUrl] = useState(null);

  useEffect(() => {
    if (!source?.file?.blob) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(source.file.blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [source]);

  return (
    <Modal open={!!source} onClose={onClose} titleId="source-title" className="extra-wide">
      <div className="row between">
        <h2 id="source-title">첨부 원본</h2>
        <button type="button" className="btn ghost" onClick={onClose}>
          닫기
        </button>
      </div>
      {source?.error ? (
        <p className="dim small question-area">{source.error}</p>
      ) : source?.file ? (
        <>
          <p className="dim small">
            {source.file.name}
            {source.file.blob.type === "application/pdf" ? ` · ${source.page || 1}페이지` : ""}
          </p>
          <div className="question-area source-preview">
            {source.file.blob.type === "application/pdf" ? (
              <>
                <p className="dim">PDF 원본을 새 탭에서 확인하세요. 열리지 않으면 원본을 다운로드해 주세요.</p>
                {objectUrl && (
                  <a
                    className="btn primary question-area"
                    href={`${objectUrl}#page=${source.page || 1}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    PDF 원본 열기
                  </a>
                )}
              </>
            ) : (
              objectUrl && <img src={objectUrl} alt="가져온 문제 사진 원본" />
            )}
          </div>
          {objectUrl && (
            <a className="btn question-area" href={objectUrl} download={source.file.name}>
              원본 다운로드
            </a>
          )}
        </>
      ) : null}
    </Modal>
  );
}
