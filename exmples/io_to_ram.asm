; Example 1: Peripheral-to-Memory DMA Read (I/O -> RAM)
; Tip: Use "Bulk I/O Input" -> ASCII -> "HELLO DM" at offset 0x00

MOV R0, 0x10        ; Destination start address in RAM
OUT DMA_ADDR, R0    ; Set DMA Memory Address Register (MAR)
MOV R1, 8           ; Number of bytes to transfer
OUT DMA_CNT, R1     ; Set DMA Word Count Register (WCR)
MOV R2, 1           ; Control = 1 (I/O -> RAM Read)
OUT DMA_CTRL, R2    ; Load DMA Control Register
DMA_REQ             ; Trigger DREQ from I/O device
ADD R3, R0, R1      ; CPU continues arithmetic during Cycle Stealing
SUB R3, R3, 2
HLT
