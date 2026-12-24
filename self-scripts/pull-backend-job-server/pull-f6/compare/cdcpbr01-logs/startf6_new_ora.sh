#!/usr/bin/ksh
. /appl/pbrc/home/pbrcadm/.profile
######################################################################################
#  Project: FCS
#  Usage:  startf6_new.sh <server code>
#  Description : It checks and determines if any DC-TRX file is ready for starting the f6
#		 process.
#		 The script will run continuously until all hospital under the specified server 
#		 are interfaced.
#        File format : DC-TRX.YYYYMMDD.XXX & DC-TRX.YYYYMMDD.XXX.cnt
#-------------------------------------------------------------------------------------
#  Amendment history
#  Candy     20120704   Initial Version               
#  Candy     20120704   Copy from startf6.sh for PMS Revamp
#  Candy     20120724   Change the date format to YYYYMMDD
#  Candy     20130115   Change the hospital list to PMS revamp go-live hospital only
#  Candy     20160526   Fixed the time zone problem
#  Candy     20240924   Copy from startf6_new.sh for supporting Oracle  
#  Steven    20250818   Refer to list [dd_hosp_new_ora.list] for Oracle rollout hosp
#  Steven    20260319   Use "grep -x" to identify "BH" and "BSH" for *exact* match
######################################################################################

# --------- check input parameter

if [ $# -gt 1 ]
then
  echo "Invalid Parameters !"
  echo "Usage: $0 20030228"
  exit 1
fi

if [ "$#" -eq 1 ]
then
        BATCHDATE=$1
else
	##TZ=24##Candy@20160526
	TZ=+16
        BATCHDATE=`date +%Y%m%d`
        ##TZ=0##Candy@20160526
        TZ=-8 
fi

#
# --------- remove the ready inst file from control directory 
# 		and reset the batch start flag to 'N' by server
#

###################
# LOOP: it will exit once all the hospital has been done the f6
###################

DDHOME=$HOME/ddintf
DD_HOSP_LIST=$DDHOME/dd_hosp_new_ora.list
DD_SRV_LIST=$DDHOME/dd_server_ora.list
#CY20120704
EXCEPTLIST=$DDHOME/log/f6exceptN_ora.list
COMPLETELIST=$DDHOME/log/f6completeN_ora.list
LOGFILE=$DDHOME/log/startf6_new_ora.$BATCHDATE.log

cd $DDHOME

DDPATH=/appl/pbrc/home/pbrcadm/ddintf


while read -r srv
do
	ENVFILE=$ENVDIR/environment.$srv
#testing
#echo $srv

	if [ ! -a $ENVFILE ]
	then
		echo "$0: ERROR - invalid parameter (server code): $srv"
		exit 1
	fi
done < $DD_SRV_LIST


if [ ! -r `echo $DD_HOSP_LIST` ]
then
	echo \*\*\* No Hospital List !
       	exit
fi

if [ ! -r `echo $DD_SRV_LIST` ]
then
	echo \*\*\* No Server List !
       	exit
fi

exec 1>>$LOGFILE 2>&1

while [ 1 = 1 ]
do

#CY20120704
rm -f log/tmp_a_f6_n_ora
rm -f log/tmp_b_f6_n_ora

#CY20120704-BEGIN
ls -l data/DC-TRX.$BATCHDATE.??? data/DC-TRX.$BATCHDATE.??   > log/tmp_a_f6_n_ora
cut -c 80-82   log/tmp_a_f6_n_ora > $DDHOME/log/NDCTRXLISTORA
ls -l data/DC-TRX.$BATCHDATE.*.cnt > log/tmp_b_f6_n_ora
cut -c 80-82   log/tmp_b_f6_n_ora > log/NDCTRXCNTLISTORA
#CY20120704-END

DD_HOSP_CNT=`cat $DD_HOSP_LIST | wc -l` 
#CY20120704
REC_CNT=`cat log/NDCTRXLISTORA | wc -l` 
FILE_CNT=`cat log/NDCTRXCNTLISTORA | wc -l` 

#CY20120704-BEGIN
echo A list of DC-TRX files are ready :
while read -r hosp 
do
echo $hosp
done < log/NDCTRXLISTORA

echo No. of Hospital Codes is ready to new interface : $DD_HOSP_CNT 
echo No. of NDCTRX file                          	 : $REC_CNT
echo No. of New Control file                         : $FILE_CNT

while read -r srv 
do

echo Environment File Setting.

	ENVFILE=$ENVDIR/environment.$srv
	. $ENVFILE

while read -r hosp
do

echo \*\*\*
echo \*\*\*
echo \*\*\* New Dispensing Drug Interface started at `date`
echo \*\*\*
echo \*\*\* Run F6 for $hosp in $srv
# testing
echo \*\*\* Start to check count file for $hosp in $srv .................

# -- Check whether a count file is ready
	if [ ! -r `echo "data/""DC-TRX"".""$BATCHDATE"".""$hosp""."cnt` ]
  	then
       		echo \*\*\* No count file for $hosp does not exist !
       		continue	
   	fi

# testing
echo \*\*\* Start to check if it is proceeded for $hosp in $srv .................


# -- Check whether it has been processed before
	if [ `grep "$srv $hosp $BATCHDATE" $COMPLETELIST| wc -l` -eq 0 ] -a [ `grep "$srv $hosp $BATCHDATE" $EXCEPTLIST| wc -l` -eq 0 ]
	then    

	    #ST@20250818
	    # -- Check whether it has been rollout to Oracle
	    if [ `grep -x $hosp $DD_HOSP_LIST| wc -l` -gt 0 ]
	    then

# testing
echo \*\*\* Start to do New Dispensing Drug Interface for $hosp in $srv.................

# -- START DDINTERFACE
		echo \*\*\* Start New Dispensing Drug Interface for $hosp $BATCHDATE `date`
 		$DDPATH/ddf6intf_new_ora.sh $srv $hosp $BATCHDATE
  		ddret=$?
	  	if [ $ddret -ne 0 ]
  		then
    			echo \*\*\* New Dispensing Drug interface failed for $hosp in $srv at `date`
  	 	fi

	    #ST@20250818
	    else
		echo \*\*\* New Dispensing Drug Interface for $hosp in $srv is SKIPPED \(hosp not found in [$DD_HOSP_LIST]\).................
	    fi

	else
echo \*\*\* New Dispensing Drug Interface for $hosp in $srv has been proceeded .................
	fi

done < log/NDCTRXLISTORA
done < $DD_SRV_LIST




# --------- exit if txn file & count file for all hospitals are ready 
echo Hosp $DD_HOSP_CNT 'File' $FILE_CNT 'Rec' $REC_CNT
if [ $DD_HOSP_CNT -eq $FILE_CNT ] -a [ $DD_HOSP_CNT -eq $REC_CNT ] 
	then
    		echo \*\*\* END of New Dispensing Drug interface at `date`
	        break
	fi
echo `date`
if [ `date +%H` -lt 5 -a `date +%H` -gt 0 ]
    	then
#------------ sleep less than 30 mins
      		sleep 1798
# 20 sec
echo sleep for 30 mins
#      		sleep 60
		echo ===============================================================================================
    	else
	    echo \*\*\* TIMEOUT ! Stop New Drug Dispensing Interface.
	    break

    	fi


done
