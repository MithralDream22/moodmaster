import { Modal, ModalHeader, ModalTitle } from '@/components/modal';
import { Exercise } from './exercise';

interface TimerProps {
  onClose: () => void;
  show: boolean;
}

export function BreathingExerciseModal({ onClose, show }: TimerProps) {
  return (
    <Modal show={show} wide onClose={onClose}>
      <ModalHeader>
        <ModalTitle>Breathing</ModalTitle>
      </ModalHeader>
      <Exercise />
    </Modal>
  );
}
