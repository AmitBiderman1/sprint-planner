import { useEffect, useRef } from 'react';

/** A modal that is open for as long as it is rendered. */
export default function Dialog({ onClose, children, ...props }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} {...props}>{children}</dialog>
  );
}
