import { AlertTriangle, LockOpen, ShieldAlert } from 'lucide-react';
import { Modal } from './Modal';
import { useDevice } from '../state/device';

interface WriteConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmed?: () => void;
}

export function WriteConfirmModal({ open, onClose, onConfirmed }: WriteConfirmModalProps) {
  const { setWriteEnabled, connection } = useDevice();

  const confirm = () => {
    setWriteEnabled(true);
    onConfirmed?.();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="解锁设备写入？"
      subtitle={`目标：${connection.productName}${connection.handshake ? ` · UID ${connection.handshake.uid}` : ''}`}
      icon={<ShieldAlert size={20} />}
      footer={
        <>
          <button className="btn btn--soft" onClick={onClose}>
            保持只读
          </button>
          <button className="btn btn--danger" onClick={confirm}>
            <LockOpen size={16} />
            解锁写入
          </button>
        </>
      }
    >
      <div className="callout callout--warn">
        <AlertTriangle size={18} />
        <div>
          <strong>解锁后，以下操作会真正写入键盘：</strong>
          <p>键位分配（VIA SET_KEYCODE）、旋钮映射（VIA SET_ENCODER）、恢复当前层默认键位、灯效参数（VIALRGB_SET_MODE）。</p>
        </div>
      </div>
      <ul className="check-list check-list--plain">
        <li>动态键位图与宏由固件保存在设备存储中，写入会修改你的按键布局。</li>
        <li>灯效设置由固件标记为持久化，修改后会保存到键盘设置区。</li>
        <li>本页面不会写入固件、不会跳转 bootloader，也不提供刷机功能。</li>
        <li>可以随时点击顶部的「写入已开启」重新锁定为只读；重新连接后也会自动回到只读。</li>
      </ul>
      <p className="conn-hint">
        建议首次连接真实设备时先只读确认键位与灯效；需要修改时先在 Layer 0 选取单个按键测试回读。
      </p>
    </Modal>
  );
}
