#
#
# Script : f6_ora.sh
# Purpose : dispense interface processing 
# dependency : ddintf.sh
#
# Usage :
#          f6_ora.sh [yymmdd] [server]  eg. f6_ora.sh 030501 CPBR1F1
#   or     f6_ora.sh [server]           eg. f6_ora.sh CPBR1F1
#
# Who         When             What
# -------------------------------------------------------
# eRic Wong   20030501         Initial Version
# Candy       20160526         Fixed the time zone problem
# Candy       20190920   	   Use environment file
#                              Change to use DBO account     
# Candy       20240919         Copy from f6.sh for supporting Oracle     
# Candy       20241025         replace sp and use perl script to call java program
# Candy       20250306         Apply logging for monitoring
#
#!/usr/bin/env bash
. /appl/pbrc/home/pbrcadm/.profile
if [ $# -eq 2 ]
then
  BATCHDATE=$1
  SRV=$2
fi
if [ $# -eq 1 ]
then
   ##TZ=24##Candy@20160526
   TZ=+16
   BATCHDATE=`date +%y%m%d` 
   SRV=$1 
   ##TZ=0##Candy@20160526
   TZ=-8
fi

. /appl/pbrc/home/pbrcadm/script/environment.$SRV

DRUGPATH=/appl/pbrc/home/pbrcadm/drugintf
LOGPATH=$DRUGPATH/log/f6post_ora.$SRV.$BATCHDATE.log

rm -f $DRUGPATH/log/f6postresults.$SRV.$BATCHDATE

exec 1>>$LOGPATH 2>&1
echo "##" 
echo "## Process F6 for $SRV"
echo "## Batch Date: $BATCHDATE  Start Time `date`" 
echo "##" 

RESULTS=$DRUGPATH/log/f6postresults.$SRV.$BATCHDATE

# Execute SQL query and process results
$ORACLE_HOME/bin/sqlplus -s $WALLET_FCS_SERVICE << ! > $RESULTS
SET PAGESIZE 0
SET FEEDBACK OFF

SELECT BATCH_NO FROM FCS.FC_F6_CONTROL
WHERE BATCH_DTE = TO_DATE('$BATCHDATE', 'YYMMDD');

!

# Iterate over each line of results
while IFS= read -r line; do
    PARAM=$(echo "$line")
    echo "### BATCHNO $PARAM   PROCESS TIME : `date`"
    perl $DRUGPATH/f6_ora.pl "$PARAM"
done < "$RESULTS"

# Check results after processed
(
$ORACLE_HOME/bin/sqlplus -s $WALLET_FCS_SERVICE <<!

SET HEADING OFF;
SET FEEDBACK OFF;
SET SERVEROUTPUT ON;
SET LINESIZE 10000;

	DECLARE 
  		V_CNT NUMBER;
	BEGIN

    V_CNT:= 0;
    SELECT COUNT(*) INTO V_CNT FROM FCS.FC_F6_CONTROL a, FCS.FC_F6_DATA b
    WHERE a.DD_HOSPITAL_CDE= b.DD_HOSPITAL_CDE
    AND a.BATCH_NO = b.BATCH_NO 
    AND a.BATCH_DTE = TO_DATE('$BATCHDATE', 'YYMMDD')
    AND a.BATCH_NO > 0
    AND a.NEW_PMS_FLG = 'Y'
    AND b.PROCESS_STATUS = 'N';

 		IF V_CNT > 0 THEN 
      DBMS_OUTPUT.PUT_LINE('F6 DISPENSE PROCESS FAILED');
      INSERT INTO fcs.support_log_hist (log_dtm, log_type, object_name, log_detail, status)
      SELECT systimestamp, 'F6DispenseProcess', 'f6_ora.sh', 'input parameter: batch_dte: $BATCHDATE' || ' , rowcount: ' || to_char(V_CNT), 'E' FROM DUAL;
    ELSE 
      DBMS_OUTPUT.PUT_LINE('F6 DISPENSE PROCESS SUCCESSFULLY');
      INSERT INTO fcs.support_log_hist (log_dtm, log_type, object_name, log_detail, status)
      SELECT systimestamp, 'F6DispenseProcess', 'f6_ora.sh', 'input parameter: batch_dte: $BATCHDATE', 'C' FROM DUAL;
  	END IF;
	END;

/  
!
)>> $RESULTS

echo "##" 
echo "## F6 for $SRV finished at `date`"
echo "##" 
