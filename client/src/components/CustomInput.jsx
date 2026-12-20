import React from 'react';

import styles from '../styles';

const regex = /^[A-Za-z0-9]+$/;

const CustomInput = ({ label, placeHolder, value, handleValueChange, onEnter }) => (
  <>
    <label htmlFor="name" className={styles.label}>{label}</label>
    <input
      type="text" maxLength={32}
      placeholder={placeHolder}
      value={value}
      onChange={(e) => {
        if (e.target.value === '' || regex.test(e.target.value)) handleValueChange(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) onEnter();
      }}
      className={styles.input}
    />
  </>
);

export default CustomInput;
