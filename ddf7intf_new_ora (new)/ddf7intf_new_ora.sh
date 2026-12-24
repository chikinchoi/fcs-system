. $HOME/.profile
##############################################################
#                                                   		 #
# Uncollected Dispensing Drug Interface kick-off script      #
# (F7)                                              		 #
# Purpose:                                          		 #
# 1. create temp table to hold data for BCP         		 #
# 2. bcp interface file into data                   		 #
# 3. create new batch no                               		 #
# 4. execute Interface stored procedures            		 #
#                                                   		 #
# WHO          WHEN       WHAT                               #
#------------------------------------------------------------#
#  Candy     20120710   Initial Version             		 #  
#  Candy     20120710   Copy from ddf7intf.sh for PMS Revamp #
#  Candy     20120710   Add one column in fc_f7_control 	 #
#  Candy     20120724   Change the date format to YYYYMMDD   #
#  Candy     20190920   Change to use DBO account    
#  Candy     20240923   Copy from ddf7intf_new.sh for supporting Oracle 
#  Candy     20240927   Creat temp table in Oracle only
#  Candy     20240930   Replace bcp to SQL Loader      
#  Candy     20250214   Apply logging for monitoring 
#  Gary      20261221   Store fc_f6_data.moe_ord_no in fc_f7_data when the same hospital and ord_no are found
##############################################################

if [ $# -ne 3 ]
then
  echo "Invalid Parameters !"
  echo "Process a specified hospital at a specific date (Input Dispensing Drug Hosp)"
  echo "Usage: $0 CPBR1F1 PYN 20030228"
fi

if [ $# -eq 3 ]
then
INPUT_SRV=$1
INPUT_HOSP=$2
INPUT_DTE=$3
fi

## development
SRV=$INPUT_SRV

HOME=/appl/pbrc/home/pbrcadm
DDHOME=$HOME/ddintf
#CY20120710
LOGFILE=$DDHOME/log/UNDRUG-TRX.$INPUT_DTE.$INPUT_SRV.log
LOGLOAD=$DDHOME/log/F7DATALOAD.$INPUT_DTE.$INPUT_SRV.log
EXCEPTLIST=$DDHOME/log/f7exceptN_ora.list
COMPLETELIST=$DDHOME/log/f7completeN_ora.list
DD_CTL=$DDHOME/f7_load.ctl
rm -f $DDHOME/log/tmp_check_f7_n_ora
rm -f $DDHOME/log/_bcpcount_f7_n_ora
rm -f $DDHOME/data/tmp_f7_data.txt

exec 1>>$LOGFILE 2>&1

if [ `grep "$INPUT_SRV $INPUT_HOSP $INPUT_DTE" $COMPLETELIST| wc -l` -gt 0 ]
then
  echo \*\*\* NEW UNCOLLECTED DISPENSING DRUG INTERFACE for $INPUT_HOSP on $INPUT_DTE in $INPUT_SRV already processe
d !
  exit 0
fi

cd $HOME

if [ ! -f $HOME/script/environment.$SRV ]
then
  echo $HOME/script/environment.$SRV not found !
  exit 9
fi

. $HOME/script/environment.$SRV

TARGET_SERVER=$WALLET_FCS_SERVICE  

echo \*\*\*
echo \*\*\*
echo \*\*\* New Uncollected Dispensing Drug Interface started at `date`
echo \*\*\*
echo \*\*\* Run F7 for $INPUT_HOSP in $SRV Server

echo \*\*\* Reading New Uncollected Dispensing Drug File

cd $DDHOME/data

DD_FILE=`echo "UNDRUG-TRX"".""$INPUT_DTE"".""$INPUT_HOSP"`
DD_FILE_CNT=`echo "UNDRUG-TRX"".""$INPUT_DTE"".""$INPUT_HOSP""."cnt`

if [ ! -r $DD_FILE ]
   then
       echo \*\*\* ERROR \(1\) : DATAFILE $DD_FILE does not exist !
       echo \*\*\* New Uncollected Dispensing Drug interface terminated with error
       echo $INPUT_HOSP $INPUT_DTE $INPUT_SRV >> $EXCEPTLIST
       exit 2
   fi

if [ ! -r $DD_FILE_CNT ]
   then
       echo \*\*\* ERROR \(2\) : DATAFILE $DD_FILE_CNT does not exist !
       echo \*\*\* New Uncollected Dispensing Drug interface terminated with error
       echo $INPUT_HOSP $INPUT_DTE $INPUT_SRV >> $EXCEPTLIST
       exit 2
   fi

## Check count against the UNDRUG.DATE.HOSP.cnt
RECCNT=`cat $DDHOME/data/$DD_FILE| wc -l`
FILECNT=`cat $DDHOME/data/$DD_FILE_CNT`

if [ $RECCNT -ne $FILECNT ]
then
       echo \*\*\* ERROR \(3\) : COUNT of $DD_FILE does not match with $DD_FILE_CNT !
       echo \*\*\* New Uncollected Dispensing Drug interface terminated with error
       echo $INPUT_SRV $INPUT_HOSP $INPUT_DTE >> $EXCEPTLIST
       exit 2
fi


        echo '_______________________________________________________________'
        echo '                                                               '
        echo \*\*\*   FILE NAME is : $DD_FILE
        echo '_______________________________________________________________'
        DATFILE=$DD_FILE


#####################################################
#
#  (1)
#  Create working table in fcs to hold
#  Load data
#
#####################################################
echo \*\*\* New Uncollected Dispensing Drug Interface Step 1 `date`
####Change to oracle format#####
(
$ORACLE_HOME/bin/sqlplus -s $WALLET_FCS_SERVICE <<!
SET FEEDBACK OFF;
/* initial set
CREATE TABLE FCS.TMP_FC_F7_DATA 
(
	HOSPITAL_CDE      VARCHAR2(3), 
	DD_HOSPITAL_CDE   VARCHAR2(3), 
	HKID              VARCHAR2(12), 
	CASE_NO           VARCHAR2(12), 
	OPAS_APPT_SEQ     NUMBER(12,0),  
	RECEIPT_NO        VARCHAR2(20), 
	MOE_ORD_NO        NUMBER(12,0), 
	ORD_NO            NUMBER(12,0), 
	DISP_DATE         VARCHAR2(8)
) ;

GRANT READ ON FCS.TMP_FC_F7_DATA TO FCS_SUPPORT;
GRANT DELETE ON FCS.TMP_FC_F7_DATA TO FCS_SERVICE;
GRANT INSERT ON FCS.TMP_FC_F7_DATA TO FCS_SERVICE;
GRANT SELECT ON FCS.TMP_FC_F7_DATA TO FCS_SERVICE;
GRANT UPDATE ON FCS.TMP_FC_F7_DATA TO FCS_SERVICE;
*/

EXEC fcs.do_truncate('tmp_fc_f7_data');
/
!
) >> $LOGFILE

RECCNT=`cat $DDHOME/data/$DATFILE| wc -l`

####Replace bcp to SQL Loader#####

LOADATA=$DDHOME/data/$DATFILE
TMPDATA=$DDHOME/data/tmp_f7_data.txt

cp $LOADATA $TMPDATA

echo \*\*\* START LOAD DATA `date`

(
$ORACLE_HOME/bin/sqlldr $TARGET_SERVER control=$DD_CTL,log=$LOGLOAD
)

echo \*\*\* END LOAD DATA `date`

BCPCNTFILE=$DDHOME/log/_bcpcount_f7_n_ora

(
$ORACLE_HOME/bin/sqlplus -s $WALLET_FCS_SERVICE <<!
SET SERVEROUTPUT ON;
SET HEADING OFF;
select 'TOTAL ', count(*) from fcs.tmp_fc_f7_data;
!
) >> $BCPCNTFILE

grep TOTAL $BCPCNTFILE | read BCPCNT BCPCNT
echo \*\*\* Total Count from FILE :  $RECCNT TABLE  $BCPCNT

if [ $BCPCNT -ne $RECCNT ]
then
  echo \*\*\* ERROR : Record count after data load \($BCPCNT\) does not equal to record count in datafile \($RECCNT\)
  echo \*\*\* New Uncollected Dispensing Drug interface terminated with error
  exit 4
fi

#CY20120712
DD_HOSPITAL_CDE=`echo $DATFILE | cut -c 21-23`
BATCH_DTE=`echo $DATFILE | cut -c 12-19`
echo \*\*\* 'Processing ....for '  $DD_HOSPITAL_CDE  ' for '  $BATCH_DTE ' batch'



#####################################################
#
#  (2)
#  a. assign new batch no.
#  b. copy records for hospitals in the designated server
#     from tmp_f7_data to fc_f7_data 
#
#####################################################
echo \*\*\* New Uncollected Dispensing Drug Interface Step 2 `date`

(
$ORACLE_HOME/bin/sqlplus -s $WALLET_FCS_SERVICE <<!

SET HEADING OFF;
SET FEEDBACK OFF;
SET SERVEROUTPUT ON;
SET LINESIZE 10000;

DECLARE 
  V_BATCHNO NUMBER;
  V_MSG     VARCHAR2(255);
  V_ERR     NUMBER;
  V_CNT     NUMBER;
BEGIN
  V_CNT := 0;
  SELECT COUNT(1) INTO V_CNT FROM FCS.FC_F7_CONTROL 
  WHERE DD_HOSPITAL_CDE = '$DD_HOSPITAL_CDE'
  AND BATCH_DTE = TO_DATE('$BATCH_DTE', 'YYYYMMDD')
  AND NEW_PMS_FLG = 'Y';

 	IF V_CNT > 0 THEN 
        V_MSG := '*** ERROR (0) : FAILURE for ' || '$DD_HOSPITAL_CDE' || ' (' || '$BATCH_DTE' || ') as it has been interfaced. ';
        GOTO QUIT_W_ERROR;
  END IF;
        
  V_CNT := 0;
  SELECT COUNT(1) INTO V_CNT FROM FCS.FC_SYS_TBL WHERE KEYNAME = 'DDF7BATCH';

  IF V_CNT = 0 THEN 
		INSERT INTO FCS.FC_SYS_TBL 
    (HOSPITAL_CDE, KEYNAME, KEYVALUE, KEYTYPE, EFF_DTM)
    VALUES
    (' ','DDF7BATCH','0', 'A', SYSDATE);
  END IF;

  V_BATCHNO := 0;
  SELECT TO_NUMBER(KEYVALUE) + 1 INTO V_BATCHNO 
  FROM FCS.FC_SYS_TBL WHERE KEYNAME = 'DDF7BATCH';

  IF V_BATCHNO = 0 THEN
    V_MSG := '*** ERROR (1): Unable to get batch_no from fc_sys_tbl';
    GOTO QUIT_W_ERROR;
  END IF;

  V_CNT := 0;
  SELECT COUNT(1) INTO V_CNT FROM FCS.FC_F7_CONTROL 
  WHERE BATCH_NO = V_BATCHNO;

  IF V_CNT > 0 THEN
    V_MSG := '*** ERROR (2): Duplicated batch_no ' || V_BATCHNO || ' already exists in fc_f7_control';
    GOTO QUIT_W_ERROR;
  END IF;

  DBMS_OUTPUT.PUT_LINE('*** Batch no = ' || V_BATCHNO);

  V_ERR := 0;
  BEGIN
    INSERT INTO FCS.FC_F7_CONTROL
    (DD_HOSPITAL_CDE, BATCH_NO, BATCH_DTE, PROCESS_DTM, NEW_PMS_FLG)
    VALUES('$DD_HOSPITAL_CDE', V_BATCHNO, TO_DATE('$BATCH_DTE', 'YYYYMMDD'), SYSDATE, 'Y');
  EXCEPTION WHEN OTHERS THEN V_ERR := SQLCODE;
  END;  

  IF V_ERR <> 0 OR SQL%ROWCOUNT <> 1 THEN
    V_MSG := '*** ERROR (3): Unable to add new entry into fc_f7_control';
    GOTO QUIT_W_ERROR;
  END IF;

  DBMS_OUTPUT.PUT_LINE('*** Adding new interface records to fc_f7_data ...');

  V_ERR := 0;
  BEGIN
    INSERT INTO FCS.FC_F7_DATA
    (BATCH_NO, HOSPITAL_CDE, DD_HOSPITAL_CDE, HKID, CASE_NO, OPAS_APPT_SEQ, 
    RECEIPT_NO, MOE_ORD_NO, ORD_NO, DISP_DATE, PROCESS_STATUS)
    SELECT V_BATCHNO ,t.HOSPITAL_CDE, t.DD_HOSPITAL_CDE, t.HKID, t.CASE_NO, t.OPAS_APPT_SEQ, 
    t.RECEIPT_NO, NVL((SELECT f6.MOE_ORD_NO FROM FCS.FC_F6_DATA f6 WHERE f6.DD_HOSPITAL_CDE = t.DD_HOSPITAL_CDE AND f6.ORD_NO = t.ORD_NO AND f6.MOE_ORD_NO IS NOT NULL ORDER BY f6.BATCH_NO DESC FETCH FIRST 1 ROW ONLY), t.MOE_ORD_NO), t.ORD_NO, t.DISP_DATE, 'N'
    FROM FCS.TMP_FC_F7_DATA t
    WHERE t.DD_HOSPITAL_CDE = '$DD_HOSPITAL_CDE';
  EXCEPTION WHEN OTHERS THEN V_ERR := SQLCODE;
  END;  

  IF V_ERR <> 0 THEN
    V_MSG := '*** ERROR (4): Error adding data to table fc_f7_data';
    GOTO QUIT_W_ERROR;
  END IF;

  DBMS_OUTPUT.PUT_LINE('*** Number of records added to fc_f7_data : ' || SQL%ROWCOUNT);

  V_ERR := 0;
  BEGIN
    UPDATE FCS.FC_F7_CONTROL
    SET PROCESS_DTM = SYSDATE
    WHERE BATCH_NO = V_BATCHNO
    AND DD_HOSPITAL_CDE = '$DD_HOSPITAL_CDE'
    AND BATCH_DTE = TO_DATE('$BATCH_DTE', 'YYYYMMDD')
    AND NEW_PMS_FLG = 'Y';
  EXCEPTION WHEN OTHERS THEN V_ERR := SQLCODE;
  END;  

  IF V_ERR <> 0 THEN
    V_MSG := '*** ERROR (5): Error update data to table fc_f7_control';
    GOTO QUIT_W_ERROR;
  END IF;

  UPDATE FCS.FC_SYS_TBL
  SET KEYVALUE = TO_CHAR(V_BATCHNO)
  WHERE KEYNAME = 'DDF7BATCH';

  COMMIT;

  DBMS_OUTPUT.PUT_LINE('*** Start new interface process ...');
  DBMS_OUTPUT.PUT_LINE('start new interface - ' || SYSTIMESTAMP);
  FCS.FCS_P_U_UNCOL_BATCH_PROCESS(V_BATCHNO);
  DBMS_OUTPUT.PUT_LINE('end new interface - ' || SYSTIMESTAMP);

    
  DBMS_OUTPUT.PUT_LINE('*** New Uncollected Dispensing Drug Interface COMPLETED SUCCESSFULLY !');
  GOTO QUIT_ALL;

  <<QUIT_W_ERROR>>
    DBMS_OUTPUT.PUT_LINE('*** ERROR : New Uncollected Dispensing Drug Interface FAILED !');
    DBMS_OUTPUT.PUT_LINE(V_MSG);

  <<QUIT_ALL>>
	  RETURN;

END;
/
!
) >> $LOGFILE


#done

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
 		SELECT COUNT(*) INTO V_CNT FROM FCS.FC_F7_CONTROL 
    WHERE DD_HOSPITAL_CDE = '$DD_HOSPITAL_CDE'
    AND BATCH_DTE = TO_DATE('$BATCH_DTE', 'YYYYMMDD')
    AND NEW_PMS_FLG = 'Y';

 		IF V_CNT > 0 THEN 
      DBMS_OUTPUT.PUT_LINE('F7 DONE SUCCESSFULLY');
      INSERT INTO fcs.support_log_hist (log_dtm, log_type, object_name, log_detail, status)
      SELECT systimestamp, 'F7ProcessInterface', 'ddf7intf_new_ora.sh', 'input parameter: dd_hospital_cde: $DD_HOSPITAL_CDE, batch_dte: $BATCH_DTE' || ' , rowcount: ' || to_char(V_CNT), 'C' FROM DUAL;
 		ELSE
      DBMS_OUTPUT.PUT_LINE('FAILED');
      INSERT INTO fcs.support_log_hist (log_dtm, log_type, object_name, log_detail, status)
      SELECT systimestamp, 'F7ProcessInterface', 'ddf7intf_new_ora.sh', 'input parameter: dd_hospital_cde: $DD_HOSPITAL_CDE, batch_dte: $BATCH_DTE', 'E' FROM DUAL;
 		END IF;
	END;
/  
!
) >> $DDHOME/log/tmp_check_f7_n_ora

if [ `grep 'F7 DONE SUCCESSFULLY' $DDHOME/log/tmp_check_f7_n_ora | wc -l` -eq 1 ]
then
        echo $INPUT_SRV $INPUT_HOSP $INPUT_DTE >> $COMPLETELIST
else
        echo $INPUT_SRV $INPUT_HOSP $INPUT_DTE >> $EXCEPTLIST
fi



echo \*\*\* END at `date`
